import { useEffect, useId, useRef, useState } from "react";
import { Bot, Loader2, RefreshCw, Send } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { buildContext, pickKnowledge, SYSTEM_PROMPT } from "../logic/aiContext";
import { simulatedAnswer, SUGGESTED_QUESTIONS } from "../logic/simulatedGuide";
import { ollamaChatStream, type OllamaMessage } from "../logic/ollama";
import { sourceLabel } from "../data/knowledge";
import type { ChatMessage } from "../types";
import AiTag from "../components/ui/AiTag";

const HISTORY_TURNS = 6;

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function Message({ m }: { m: ChatMessage }) {
  if (m.role === "user") {
    return (
      <div className="ml-10 rounded-2xl rounded-br-sm bg-forest-600 p-3 text-white">
        <p className="whitespace-pre-wrap">{m.text}</p>
      </div>
    );
  }
  const isAi = m.origin === "ai";
  return (
    <div className={`mr-6 rounded-2xl rounded-bl-sm border p-3 ${isAi ? "border-sky-200 bg-sky-50/70" : "border-sand-200 bg-white"}`}>
      <div className="mb-1">
        {isAi ? (
          <AiTag label="AI-svar" />
        ) : (
          <span className="inline-block rounded-full bg-sand-100 px-2 py-0.5 text-xs font-medium">Simulerad guide</span>
        )}
      </div>
      {m.note && <p className="mb-1 text-sm text-ink-soft">{m.note}</p>}
      <p className="whitespace-pre-wrap">{m.text}</p>
      {m.sources && m.sources.length > 0 && (
        <p className="mt-2 border-t border-sand-200 pt-2 text-sm text-ink-soft">
          Baserat på:{" "}
          {m.sources.map((s, i) => (
            <span key={s.id}>
              {i > 0 && ", "}
              <a href={s.sourceUrl} target="_blank" rel="noreferrer" className="text-forest-700 underline">
                {sourceLabel(s)}
              </a>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

export default function GuidePage() {
  const { state } = useApp();
  const { status, model, recheck, messages, setMessages } = useAi();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setInput("");
    const userMsg: ChatMessage = { id: newId(), role: "user", text: q };
    const history = messages;
    setMessages((prev) => [...prev, userMsg]);

    if (status !== "online" || !model) {
      const a = simulatedAnswer(state, q);
      setMessages((prev) => [...prev, { id: newId(), role: "assistant", origin: "simulated", text: a.text, sources: a.sources }]);
      return;
    }

    setBusy(true);
    const sources = pickKnowledge(state, q);
    const chat: OllamaMessage[] = [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "system", content: `KONTEXT:\n${buildContext(state, sources)}` },
      ...history.slice(-HISTORY_TURNS).map((m) => ({ role: m.role, content: m.text }) as OllamaMessage),
      { role: "user", content: q },
    ];
    // The answer message is added at the first token and updated as text streams in.
    const answerId = newId();
    try {
      await ollamaChatStream(model, chat, (textSoFar) => {
        setMessages((prev) =>
          prev.some((m) => m.id === answerId)
            ? prev.map((m) => (m.id === answerId ? { ...m, text: textSoFar } : m))
            : [...prev, { id: answerId, role: "assistant", origin: "ai", text: textSoFar, sources }],
        );
      });
    } catch {
      const a = simulatedAnswer(state, q);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== answerId),
        {
          id: newId(),
          role: "assistant",
          origin: "simulated",
          note: "AI:n svarade inte. Här är den simulerade guidens svar.",
          text: a.text,
          sources: a.sources,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 border-b border-sand-200 bg-paper/95 px-5 pt-6 pb-3 backdrop-blur">
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-forest-800">
          <Bot size={26} aria-hidden="true" /> Guide
        </h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
          {status === "checking" && <span className="text-ink-soft">Letar efter lokal AI …</span>}
          {status === "online" && (
            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-sky-900">
              AI: {model} · körs lokalt via Ollama
            </span>
          )}
          {status === "offline" && (
            <>
              <span className="rounded-full bg-sand-100 px-2 py-0.5">Simulerad guide – ingen AI är ansluten</span>
              <button type="button" onClick={recheck} className="inline-flex min-h-11 items-center gap-1 text-forest-700 underline">
                <RefreshCw size={14} aria-hidden="true" /> Försök igen
              </button>
            </>
          )}
        </div>
        <p className="mt-1 text-xs text-ink-soft">
          Guiden ger råd utifrån MCF:s information och din beredskap. Den ändrar aldrig något själv.
        </p>
      </header>

      <div className="flex-1 space-y-3 px-4 py-4">
        {messages.length === 0 && (
          <p className="rounded-2xl bg-forest-50 p-4 text-forest-900">
            Hej! Fråga mig om din beredskap, eller välj en fråga nedan. Ett steg i taget.
          </p>
        )}
        {messages.map((m) => (
          <Message key={m.id} m={m} />
        ))}
        {busy && messages[messages.length - 1]?.role === "user" && (
          <p className="flex items-center gap-2 text-ink-soft" role="status">
            <Loader2 size={18} className="animate-spin" aria-hidden="true" /> Guiden tänker …
          </p>
        )}
        <div ref={endRef} />
      </div>

      <div className="sticky bottom-0 border-t border-sand-200 bg-paper/95 px-3 pt-2 pb-3 backdrop-blur">
        <div className="no-scrollbar mb-2 flex gap-2 overflow-x-auto" role="group" aria-label="Förslag på frågor">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => ask(q)}
              disabled={busy}
              className="min-h-11 shrink-0 rounded-full border border-forest-300 bg-white px-3 text-sm text-forest-800 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
          className="flex gap-2"
        >
          <label htmlFor={inputId} className="sr-only">
            Skriv din fråga
          </label>
          <input
            id={inputId}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Skriv din fråga …"
            className="min-h-11 flex-1 rounded-xl border border-sand-300 bg-white px-3"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            aria-label="Skicka"
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest-600 text-white disabled:opacity-50"
          >
            <Send size={18} aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}
