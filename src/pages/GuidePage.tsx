import { useEffect, useId, useRef, useState } from "react";
import { Bot, Loader2, RefreshCw, Send } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { chatSafely, NO_AI_TEXT, type AiMode } from "../logic/ai";
import type { ChatMessage } from "../types";
import AiTag from "../components/ui/AiTag";
import LabelledText from "../components/ui/LabelledText";
import ProposalCard from "../components/ProposalCard";

const SUGGESTED_QUESTIONS = [
  "Vad borde jag prioritera härnäst?",
  "Vad saknar jag i min hemberedskap?",
  "Vad kan vi göra tillsammans i mitt kvarter?",
  "Var är närmaste skyddsrum?",
  "Vad betyder Hesa Fredrik-signalerna?",
];

const MODE_OPTION_LABELS: Record<AiMode, string> = {
  none: "Ingen AI",
  ollama: "Ollama (lokal)",
  server: "Server-AI (via server)",
};

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function Message({ m, onDecide }: { m: ChatMessage; onDecide: (proposalId: string, status: "accepted" | "rejected") => void }) {
  if (m.role === "user") {
    return (
      <div className="ml-10 rounded-2xl rounded-br-sm bg-forest-600 p-3 text-white">
        <p className="whitespace-pre-wrap">{m.text}</p>
      </div>
    );
  }
  const isAi = m.origin === "ai";
  return (
    <div className={`mr-6 rounded-2xl rounded-bl-sm border p-3 ${isAi ? "border-sky-200 bg-sky-50/70" : "border-amber-200 bg-amber-50"}`}>
      <div className="mb-1">
        {isAi ? (
          <AiTag label="AI-svar" />
        ) : (
          <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-950">Inget svar</span>
        )}
      </div>
      {m.note && <p className="mb-1 text-sm text-ink-soft">{m.note}</p>}
      <LabelledText text={m.text} />
      {m.sources && m.sources.length > 0 && (
        <p className="mt-2 border-t border-sand-200 pt-2 text-sm text-ink-soft">
          Baserat på:{" "}
          {m.sources.map((s, i) => (
            <span key={s.label}>
              {i > 0 && ", "}
              {s.url ? (
                <a href={s.url} target="_blank" rel="noreferrer" className="text-forest-700 underline">
                  {s.label}
                </a>
              ) : (
                s.label
              )}
            </span>
          ))}
        </p>
      )}
      {m.proposals?.map((p) => (
        <ProposalCard key={p.proposal.id} item={p} onDecide={(status) => onDecide(p.proposal.id, status)} />
      ))}
      {isAi && !m.refusal && m.sources && m.sources.length === 0 && (
        <p className="mt-2 flex items-center gap-2 border-t border-sand-200 pt-2 text-sm text-ink-soft">
          <AiTag label="AI-förslag" /> Inga källor – AI-förslag
        </p>
      )}
    </div>
  );
}

export default function GuidePage() {
  const { state } = useApp();
  const { status, mode, modeLabel, adapter, availableModes, setMode, recheck, messages, setMessages, serverName } = useAi();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  const modeId = useId();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setInput("");
    const userMsg: ChatMessage = { id: newId(), role: "user", text: q };
    // Only the user's messages and real AI answers go to the AI, not error messages or refusal messages.
    const history = messages
      .filter((m) => m.role === "user" || (m.origin === "ai" && !m.refusal))
      .map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, userMsg]);
    setBusy(true);

    // The answer message is added at the first text and replaced as text streams in.
    // `sources` stays undefined while streaming; the final answer sets it (also when empty).
    const answerId = newId();
    const put = (msg: ChatMessage) =>
      setMessages((prev) => (prev.some((m) => m.id === answerId) ? prev.map((m) => (m.id === answerId ? msg : m)) : [...prev, msg]));
    try {
      const answer = await chatSafely(adapter, { question: q, history, state }, (textSoFar) =>
        put({ id: answerId, role: "assistant", origin: "ai", text: textSoFar }),
      );
      put({
        id: answerId,
        role: "assistant",
        origin: answer.origin,
        text: answer.text,
        sources: answer.sources,
        note: answer.note,
        refusal: answer.refusal,
        proposals: answer.proposals.map((proposal) => ({ proposal, status: "pending" as const })),
      });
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
          {status === "checking" && <span className="text-ink-soft">Letar efter AI …</span>}
          {status !== "checking" && (
            <span className={`rounded-full px-2 py-0.5 ${mode === "none" ? "bg-amber-100 text-amber-950" : "bg-sky-50 text-sky-900"}`}>
              {modeLabel}
            </span>
          )}
          {status !== "checking" && availableModes.length > 1 && (
            <>
              <label htmlFor={modeId} className="sr-only">
                Välj AI-läge
              </label>
              <select
                id={modeId}
                value={mode}
                onChange={(e) => setMode(e.target.value as AiMode)}
                className="min-h-11 rounded-xl border border-sand-300 bg-white px-2"
              >
                {availableModes.map((m) => (
                  <option key={m} value={m}>
                    {m === "server" ? `${serverName} (via server)` : MODE_OPTION_LABELS[m]}
                  </option>
                ))}
              </select>
            </>
          )}
          {status !== "checking" && availableModes.length <= 1 && (
            <button type="button" onClick={recheck} className="inline-flex min-h-11 items-center gap-1 text-forest-700 underline">
              <RefreshCw size={14} aria-hidden="true" /> Leta efter AI igen
            </button>
          )}
        </div>
        <p className="mt-1 text-xs text-ink-soft">
          Guiden ger råd utifrån MCF:s information och din beredskap. Den ändrar aldrig något själv.
        </p>
      </header>

      <div className="flex-1 space-y-3 px-4 py-4">
        {messages.length === 0 && status !== "checking" && mode === "none" && (
          <p className="rounded-2xl bg-amber-50 p-4 text-amber-950" role="status">
            {NO_AI_TEXT}
          </p>
        )}
        {messages.length === 0 && mode !== "none" && (
          <p className="rounded-2xl bg-forest-50 p-4 text-forest-900">
            Hej! Fråga mig om din beredskap, eller välj en fråga nedan. Ett steg i taget.
          </p>
        )}
        {messages.map((m) => (
          <Message
            key={m.id}
            m={m}
            onDecide={(proposalId, status) =>
              setMessages((prev) =>
                prev.map((x) =>
                  x.id === m.id ? { ...x, proposals: x.proposals?.map((p) => (p.proposal.id === proposalId ? { ...p, status } : p)) } : x,
                ),
              )
            }
          />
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
              disabled={busy || mode === "none"}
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
            placeholder={mode === "none" ? "Ingen AI ansluten" : "Skriv din fråga …"}
            disabled={mode === "none"}
            className="min-h-11 flex-1 rounded-xl border border-sand-300 bg-white px-3"
          />
          <button
            type="submit"
            disabled={busy || !input.trim() || mode === "none"}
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
