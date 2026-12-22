import { useRef, useState } from "react";
import { Loader2, Send, Undo2 } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { providerDataNote } from "../logic/ai/modes";
import { finishInterview, readFreeTextAnswer } from "../logic/interview";
import { AiError, type AiAdapter } from "../logic/ai/types";
import { errorText } from "../logic/ai/chat";
import { applyProposal } from "../logic/proposals";
import type { AppState } from "../types";
import AiTag from "./ui/AiTag";
import LabelledText from "./ui/LabelledText";

/** saved: what was saved from this answer. undo: the state before, for "Ångra". */
type Turn = { id: string; role: "user" | "assistant"; text: string; failed?: boolean; saved?: string[]; undo?: AppState; undone?: boolean };

type Props = {
  adapter: AiAdapter;
  onClose: () => void;
  /** Switch to the fixed questions with buttons. */
  onUseButtons: () => void;
};

/** Shown at once, so the user never waits for the first question (persona test 2026-12-17). */
const FIRST_QUESTION =
  "Hej! Jag ställer några korta frågor, så kan appen räkna ut vad ni behöver. Du kan hoppa över vilken fråga som helst.\n\n**Hur många är ni i hushållet, och vilka är det?** Till exempel: \"Jag och min fru, och två barn på 3 och 7 år.\"";

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Interview as a chat with the AI (skill intervju-profil). The answers are saved in the profile at once (the user has
 * just given them), and every saved change can be undone. Health information is never saved without consent.
 */
export default function AiInterview({ adapter, onClose, onUseButtons }: Props) {
  const { state, update } = useApp();
  const { serverName } = useAi();
  const dataNote = providerDataNote(serverName);
  const [turns, setTurns] = useState<Turn[]>([{ id: "start", role: "assistant", text: FIRST_QUESTION }]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const failures = turns.filter((t) => t.failed).length;
  const stateRef = useRef(state);
  stateRef.current = state;

  async function send(text: string) {
    if (busy) return;
    const user: Turn = { id: newId(), role: "user", text };
    // Failed turns are not the AI's answers and are not sent back as history.
    const history = turns.filter((t) => !t.failed).map((t) => ({ role: t.role, text: t.text }));
    setTurns((prev) => [...prev, user]);
    setInput("");
    setBusy(true);
    const answerId = newId();
    const put = (turn: Turn) =>
      setTurns((prev) => (prev.some((t) => t.id === answerId) ? prev.map((t) => (t.id === answerId ? turn : t)) : [...prev, turn]));
    try {
      const answer = await adapter.chat({ question: text, history, state, skill: "intervju-profil" }, (soFar) =>
        put({ id: answerId, role: "assistant", text: soFar }),
      );
      // Save the profile changes at once, on top of the latest state (stateRef), so nothing done meanwhile is lost.
      const before = stateRef.current;
      const saved: string[] = [];
      const next = answer.proposals
        .filter((p) => p.tool === "uppdatera_profil")
        .reduce((acc, p) => {
          const r = applyProposal(acc, p);
          saved.push(...r.lines);
          return r.state;
        }, before);
      if (saved.length > 0) update(() => next);
      put({ id: answerId, role: "assistant", text: answer.text, ...(saved.length > 0 ? { saved, undo: before } : {}) });
    } catch (e) {
      const text = e instanceof AiError && e.code === "refusal" ? e.message : errorText(serverName, e);
      put({ id: answerId, role: "assistant", text, failed: true });
    } finally {
      setBusy(false);
    }
  }

  function undo(turn: Turn) {
    if (!turn.undo) return;
    const prev = turn.undo;
    // Only the fields the interview changes are restored.
    update((s) => ({ ...s, household: prev.household, profile: { ...prev.profile, answered: s.profile.answered }, inventory: prev.inventory }));
    setTurns((all) => all.map((t) => (t.id === turn.id ? { ...t, undone: true } : t)));
  }

  const lastSaved = [...turns].reverse().find((t) => t.saved && !t.undone);

  /** Switch to buttons without losing what was written: the simplest facts are read from the text without AI. */
  function switchToButtons() {
    const written = turns.filter((t) => t.role === "user").map((t) => t.text).join(". ");
    if (written) update((s) => readFreeTextAnswer(s, written).state);
    onUseButtons();
  }

  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-sky-50 p-2 text-sm text-sky-900">
        Det du skriver här skickas till AI:n ({serverName}). Svaren sparas direkt i profilen på den här enheten, och du kan ångra. Hälsa och
        medicin sparas bara om du har gett samtycke.{dataNote && ` ${dataNote}`}
      </p>

      <div className="space-y-3" aria-live="polite">
        {turns.map((t) =>
          t.role === "user" ? (
            <div key={t.id} className="ml-10 rounded-2xl rounded-br-sm bg-forest-600 p-3 text-white">
              <p className="whitespace-pre-wrap">{t.text}</p>
            </div>
          ) : (
            <div
              key={t.id}
              className={`mr-6 rounded-2xl rounded-bl-sm border p-3 ${t.failed ? "border-amber-200 bg-amber-50" : "border-sky-200 bg-sky-50/70"}`}
            >
              {!t.failed && t.id !== "start" && (
                <div className="mb-1">
                  <AiTag label="AI-svar" />
                </div>
              )}
              <LabelledText text={t.text} />
              {t.saved && (
                <div className="mt-2 rounded-lg border border-forest-200 bg-white p-2 text-sm">
                  <p className="font-medium text-forest-900">{t.undone ? "Ångrat. Inget av detta är sparat:" : "Sparat i profilen:"}</p>
                  <ul className="mt-1 list-disc pl-5">
                    {t.saved.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                  {!t.undone && t === lastSaved && (
                    <button type="button" onClick={() => undo(t)} className="mt-1 inline-flex min-h-11 items-center gap-1 font-medium text-forest-700 underline">
                      <Undo2 size={14} aria-hidden="true" /> Ångra
                    </button>
                  )}
                </div>
              )}
              {t.failed && (
                <button type="button" onClick={switchToButtons} className="btn-secondary mt-2">
                  Svara med knappar i stället
                </button>
              )}
            </div>
          ),
        )}
        {busy && (
          <p className="flex items-center gap-2 text-ink-soft" role="status">
            <Loader2 size={18} className="animate-spin" aria-hidden="true" /> AI:n läser ditt svar …
          </p>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) void send(input.trim());
        }}
        className="flex gap-2"
      >
        <label htmlFor="ai-interview-input" className="sr-only">
          Ditt svar till intervjun
        </label>
        <input
          id="ai-interview-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Skriv ditt svar …"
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

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void send("Hoppa över den frågan.")} className="btn-secondary">
          Hoppa över
        </button>
        {failures === 0 && (
          <button type="button" onClick={switchToButtons} className="btn-secondary">
            Svara med knappar i stället
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            update(finishInterview);
            onClose();
          }}
          className="min-h-11 px-3 text-sm font-medium text-forest-700 underline underline-offset-2"
        >
          Klar med intervjun
        </button>
      </div>
    </div>
  );
}
