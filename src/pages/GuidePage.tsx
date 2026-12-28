import { useEffect, useId, useRef, useState } from "react";
import { Bot, Loader2, RefreshCw, Send, Settings } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { chatSafely, type AiMode } from "../logic/ai";
import { briefing, matchQuestion, quickAnswer, suggestedQuestions } from "../logic/quickAnswers";
import type { ChatMessage } from "../types";
import AiTag from "../components/ui/AiTag";
import LabelledText from "../components/ui/LabelledText";
import ProposalCard from "../components/ProposalCard";
import { isSolo } from "../logic/solo";

const MODE_OPTION_LABELS: Record<AiMode, string> = {
  none: "Ingen AI",
  ollama: "Ollama direkt i webbläsaren",
  server: "Via appens server",
};

/** Asked together with a suggested question, so the AI adds to the app's answer instead of repeating it. */
// One answer per question (persona test 2026-12-22): after the app's own answer the AI only adds what is specific to the group.
const ADD_TO_RULES =
  "\n\n(Appen har redan visat MCF:s grundsvar ovan. Upprepa det inte. Skriv högst två meningar om det som gäller just vår grupp. Använd bara uppgifter som uttryckligen står i profilen och hitta inte på något. Finns inget sådant: svara bara med ordet INGET.)";
const NOTHING_TO_ADD = /^\s*INGET[.!]?\s*$/i;
/** After the app's own answer, the AI's addition is not waited for longer than this (persona test 2026-12-22: over 80 s). */
const ADDITION_TIMEOUT_MS = 20000;

/** What the user is typing survives switching tabs (the page unmounts). */
let draft = "";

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
  const isRules = m.origin === "rules";
  const style = isAi ? "border-sky-200 bg-sky-50/70" : isRules ? "border-forest-200 bg-forest-50" : "border-amber-200 bg-amber-50";
  return (
    <div className={`mr-6 rounded-2xl rounded-bl-sm border p-3 ${style}`}>
      <div className="mb-1">
        {isAi ? (
          <AiTag label="AI-svar" />
        ) : isRules ? (
          <span className="inline-block rounded-full bg-forest-100 px-2 py-0.5 text-xs font-medium text-forest-900">Appens svar enligt MCF, ingen AI</span>
        ) : (
          <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-950">AI:n svarade inte</span>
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
      {isAi && !m.refusal && !m.note && m.sources && m.sources.length === 0 && (
        <p className="mt-2 flex items-center gap-2 border-t border-sand-200 pt-2 text-sm text-ink-soft">
          <AiTag label="AI-förslag" /> Inga källor – AI-förslag
        </p>
      )}
    </div>
  );
}

export default function GuidePage() {
  const { state } = useApp();
  const { status, mode, modeLabel, adapter, availableModes, setMode, recheck, messages, setMessages } = useAi();
  const [input, setInputState] = useState(draft);
  const setInput = (v: string) => {
    draft = v;
    setInputState(v);
  };
  // Number of AI answers still on their way. The guide is never locked while the AI works (persona test 2026-12-17).
  const [pending, setPending] = useState(0);
  const busy = pending > 0;
  const inputId = useId();
  const modeId = useId();
  const endRef = useRef<HTMLDivElement>(null);
  const hasAi = mode !== "none";

  // Proactive start: the guide opens with the group's situation, without the user having to ask (spec 6).
  useEffect(() => {
    if (messages.length > 0) return;
    const b = briefing(state);
    setMessages([{ id: newId(), role: "assistant", origin: "rules", text: b.text, sources: b.sources }]);
    // Only when the chat is empty (first visit, or after "Börja om").
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  /** quickId: a suggested question. The app's own answer is shown at once, and the AI adds to it. */
  async function ask(question: string, quickId?: string) {
    const q = question.trim();
    if (!q) return;
    setInput("");
    const userMsg: ChatMessage = { id: newId(), role: "user", text: q };
    // Only the user's messages and real AI answers go to the AI, not error messages or the app's own answers.
    const history = messages
      .filter((m) => m.role === "user" || (m.origin === "ai" && !m.refusal))
      .map((m) => ({ role: m.role, text: m.text }));
    // A longer question of one's own gets a full AI answer, not the app's ready answer again (persona test 2026-12-22).
    const matched = quickId ?? (q.split(/\s+/).length <= 8 ? matchQuestion(q) : null);
    const quick = matched ? quickAnswer(matched, state) : null;
    setMessages((prev) => [
      ...prev,
      userMsg,
      ...(quick ? [{ id: newId(), role: "assistant" as const, origin: "rules" as const, text: quick.text, sources: quick.sources }] : []),
    ]);
    if (!hasAi) {
      if (!quick) {
        setMessages((prev) => [
          ...prev,
          { id: newId(), role: "assistant", origin: "error", text: "Egna frågor kräver AI, och ingen AI är ansluten. Frågorna ovanför chattrutan svarar direkt." },
        ]);
      }
      return;
    }
    setPending((n) => n + 1);

    // The answer message is added at the first text and replaced as text streams in.
    const answerId = newId();
    const put = (msg: ChatMessage) =>
      setMessages((prev) => (prev.some((m) => m.id === answerId) ? prev.map((m) => (m.id === answerId ? msg : m)) : [...prev, msg]));
    try {
      // After the app's own answer the addition is shown only when it is complete, so "INGET" never flashes by.
      const call = chatSafely(adapter, { question: quick ? q + ADD_TO_RULES : q, history, state }, (textSoFar) => {
        if (!quick) put({ id: answerId, role: "assistant", origin: "ai", text: textSoFar });
      });
      const answer = quick
        ? await Promise.race([
            call,
            new Promise<Awaited<typeof call>>((resolve) =>
              setTimeout(() => resolve({ text: "", sources: [], proposals: [], origin: "error" }), ADDITION_TIMEOUT_MS),
            ),
          ])
        : await call;
      if (quick && answer.origin === "ai" && NOTHING_TO_ADD.test(answer.text)) return;
      // When the app already answered, a failed AI call only needs a short note.
      if (answer.origin === "error" && quick) {
        put({ id: answerId, role: "assistant", origin: "error", text: "AI:n hann inte lägga till något. Svaret ovan gäller." });
        return;
      }
      if (answer.origin === "error") {
        put({ id: answerId, role: "assistant", origin: "error", text: `${answer.text} Frågorna ovanför chattrutan svarar direkt, utan AI.` });
        return;
      }
      put({
        id: answerId,
        role: "assistant",
        origin: answer.origin,
        text: answer.text,
        sources: answer.sources,
        note: quick && answer.origin === "ai" ? (isSolo(state) ? "Tillägg för dig" : "Tillägg för er grupp") : answer.note,
        refusal: answer.refusal,
        proposals: answer.proposals.map((proposal) => ({ proposal, status: "pending" as const })),
      });
    } finally {
      setPending((n) => n - 1);
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 border-b border-sand-200 bg-paper/95 px-5 pt-6 pb-3 backdrop-blur">
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-forest-800">
          <Bot size={26} aria-hidden="true" /> Guide
        </h1>
        <p className="mt-1 text-sm text-ink-soft">
          Råd utifrån MCF och det du har fyllt i. Guiden ändrar aldrig något utan att du säger ja.
          {status !== "checking" && !hasAi && " Just nu svarar bara appen själv, utan AI."}
        </p>
        <details className="mt-1 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center gap-1 text-ink-soft">
            <Settings size={14} aria-hidden="true" /> AI-inställningar
          </summary>
          <div className="mt-1 flex flex-wrap items-center gap-2" aria-live="polite">
            {status === "checking" ? (
              <span className="text-ink-soft">Letar efter AI …</span>
            ) : (
              <span className="rounded-full bg-sand-100 px-2 py-0.5">{modeLabel}</span>
            )}
            {status !== "checking" && availableModes.length > 1 && (
              <>
                <label htmlFor={modeId} className="sr-only">
                  Välj AI-läge
                </label>
                <select id={modeId} value={mode} onChange={(e) => setMode(e.target.value as AiMode)} className="min-h-11 rounded-xl border border-sand-300 bg-white px-2">
                  {availableModes.map((m) => (
                    <option key={m} value={m}>
                      {MODE_OPTION_LABELS[m]}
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
        </details>
      </header>

      <div className="flex-1 space-y-3 px-4 py-4">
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
        {busy && (
          <p className="flex items-center gap-2 text-ink-soft" role="status">
            <Loader2 size={18} className="animate-spin" aria-hidden="true" /> AI:n tittar på om den kan lägga till något …
          </p>
        )}
        <div ref={endRef} />
      </div>

      <div className="sticky bottom-0 border-t border-sand-200 bg-paper/95 px-3 pt-2 pb-3 backdrop-blur">
        {/* Wraps instead of scrolling sideways, so every question is visible (persona test 2026-12-17). */}
        <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Förslag på frågor">
          {suggestedQuestions(state).map((q) => (
            <button
              key={q.id}
              type="button"
              onClick={() => ask(q.text, q.id)}
              className="min-h-11 rounded-full border border-forest-300 bg-white px-3 text-sm text-forest-800 disabled:opacity-50"
            >
              {q.text}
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
            placeholder={hasAi ? "Skriv din fråga …" : "Skriv en fråga, eller tryck på en fråga ovan"}
            className="min-h-11 flex-1 rounded-xl border border-sand-300 bg-white px-3"
          />
          <button
            type="submit"
            disabled={!input.trim()}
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
