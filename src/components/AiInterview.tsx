import { useEffect, useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { providerDataNote } from "../logic/ai/modes";
import { finishInterview } from "../logic/interview";
import { AiError, type AiAdapter } from "../logic/ai/types";
import { errorText } from "../logic/ai/chat";
import { applyProposal, previewProposal } from "../logic/proposals";
import type { ProposalItem } from "../types";
import AiTag from "./ui/AiTag";
import LabelledText from "./ui/LabelledText";
import ProposalCard from "./ProposalCard";

type Turn = { id: string; role: "user" | "assistant"; text: string; hidden?: boolean; refusal?: boolean; proposals?: ProposalItem[] };

type Props = {
  adapter: AiAdapter;
  onClose: () => void;
};

const START = "Hej! Jag vill göra intervjun. Ställ den första frågan.";

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Interview as a chat with the AI (skill intervju-profil). Changes to the profile are proposals the user approves. */
export default function AiInterview({ adapter, onClose }: Props) {
  const { state, update } = useApp();
  const { serverName } = useAi();
  const dataNote = providerDataNote(serverName);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  async function send(text: string, hidden = false) {
    if (busy) return;
    const user: Turn = { id: newId(), role: "user", text, hidden };
    // Refusal messages are not the AI's answers and are not sent back as history.
    const history = turns.filter((t) => !t.refusal).map((t) => ({ role: t.role, text: t.text }));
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
      put({
        id: answerId,
        role: "assistant",
        text: answer.text,
        proposals: answer.proposals.filter((p) => p.tool === "uppdatera_profil").map((proposal) => ({ proposal, status: "pending" as const })),
      });
    } catch (e) {
      if (e instanceof AiError && e.code === "refusal") {
        // The AI declined: show the message as it is.
        put({ id: answerId, role: "assistant", text: e.message, refusal: true });
        return;
      }
      // No made-up questions: say what went wrong. The user can send the answer again.
      put({ id: answerId, role: "assistant", text: errorText(serverName, e), refusal: true });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void send(START, true);
  }, []);

  function decide(turnId: string, proposalId: string, status: "accepted" | "rejected") {
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId ? { ...t, proposals: t.proposals?.map((p) => (p.proposal.id === proposalId ? { ...p, status } : p)) } : t,
      ),
    );
  }

  // Proposals still waiting for an answer. They are easy to miss, and finishing without saving them loses them.
  const pending = turns.flatMap((t) =>
    (t.proposals ?? []).filter((p) => p.status === "pending" && previewProposal(state, p.proposal).canApply).map((p) => ({ turnId: t.id, item: p })),
  );

  function saveAllPending() {
    update((s) => pending.reduce((acc, { item }) => applyProposal(acc, item.proposal).state, s));
    for (const { turnId, item } of pending) decide(turnId, item.proposal.id, "accepted");
  }

  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-sky-50 p-2 text-sm text-sky-900" role="status">
        Intervju med {serverName} via servern. Det du skriver här skickas till AI-tjänsten, så skriv inget du inte vill dela. Uppgifter i din profil om hälsa och medicin skickas bara om du har gett samtycke. {serverName} föreslår ändringar i din profil, och inget sparas förrän du godkänner.
        {dataNote && ` ${dataNote}`}
      </p>

      <div className="space-y-3" aria-live="polite">
        {turns
          .filter((t) => !t.hidden)
          .map((t) =>
            t.role === "user" ? (
              <div key={t.id} className="ml-10 rounded-2xl rounded-br-sm bg-forest-600 p-3 text-white">
                <p className="whitespace-pre-wrap">{t.text}</p>
              </div>
            ) : (
              <div key={t.id} className="mr-6 rounded-2xl rounded-bl-sm border border-sky-200 bg-sky-50/70 p-3">
                <div className="mb-1">
                  <AiTag label="AI-svar" />
                </div>
                <LabelledText text={t.text} />
                {t.proposals?.map((p) => (
                  <ProposalCard key={p.proposal.id} item={p} onDecide={(s) => decide(t.id, p.proposal.id, s)} />
                ))}
              </div>
            ),
          )}
        {busy && (
          <p className="flex items-center gap-2 text-ink-soft" role="status">
            <Loader2 size={18} className="animate-spin" aria-hidden="true" /> {serverName} tänker …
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
          Ditt svar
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

      {pending.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="status">
          <p>
            {pending.length === 1
              ? "1 ändring i profilen är inte sparad. Den försvinner om du avslutar utan att spara."
              : `${pending.length} ändringar i profilen är inte sparade. De försvinner om du avslutar utan att spara.`}
          </p>
          <button type="button" onClick={saveAllPending} className="btn-secondary">
            Spara alla ändringar
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void send("Hoppa över den frågan.")} className="btn-secondary">
          Hoppa över
        </button>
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
