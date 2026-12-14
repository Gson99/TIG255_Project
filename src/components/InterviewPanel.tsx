import { useEffect, useState } from "react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import {
  answerQuestion,
  finishInterview,
  interviewProgress,
  nextQuestion,
  skipQuestion,
  type AnswerValue,
  type InterviewQuestion,
} from "../logic/interview";
import { declineConsent, giveConsent } from "../logic/profile";
import type { AppState, PlaceKind } from "../types";
import AiInterview from "./AiInterview";
import ConsentCard from "./ConsentCard";
import ProgressBar from "./ui/ProgressBar";

const inputClass = "min-h-11 w-full rounded-lg border border-sand-300 bg-white px-3 text-base";

function initialNumber(q: InterviewQuestion, state: AppState): string {
  if (q.id === "vuxna") return String(state.household.adults);
  if (q.id === "barn") return String(state.household.children);
  const key = q.id === "lager-vatten" ? "water" : q.id === "lager-mat" ? "food" : q.id === "lager-kontanter" ? "cash" : null;
  const have = key ? state.inventory[key] : undefined;
  return have === undefined ? "" : String(have);
}

/** The input for one question. Remounted for every question (key), so the draft starts fresh. */
function QuestionForm({ q, state, onAnswer }: { q: InterviewQuestion; state: AppState; onAnswer: (v: AnswerValue) => void }) {
  const [text, setText] = useState(q.kind === "number" ? initialNumber(q, state) : "");
  const [placeKind, setPlaceKind] = useState<PlaceKind>("jobb");

  if (q.kind === "yesno") {
    return (
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => onAnswer(true)} className="min-h-12 rounded-xl bg-forest-600 font-semibold text-white hover:bg-forest-700">
          Ja
        </button>
        <button type="button" onClick={() => onAnswer(false)} className="min-h-12 rounded-xl border border-forest-300 bg-white font-semibold text-forest-800">
          Nej
        </button>
      </div>
    );
  }

  if (q.kind === "choice") {
    return (
      <div className="space-y-2">
        {q.options?.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onAnswer(o.value)}
            className="min-h-11 w-full rounded-xl border border-forest-300 bg-white px-3 text-left font-medium text-forest-900 hover:bg-forest-50"
          >
            {o.label}
          </button>
        ))}
      </div>
    );
  }

  const canSubmit = q.kind === "number" ? text.trim() !== "" && Number.isFinite(Number(text)) : text.trim() !== "";
  const submit = () => {
    if (!canSubmit) return;
    if (q.kind === "number") onAnswer(Number(text));
    else if (q.kind === "place") onAnswer({ kind: placeKind, description: text.trim() });
    else onAnswer(text.trim());
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="space-y-2"
    >
      {q.kind === "place" && (
        <select aria-label="Typ av plats" value={placeKind} onChange={(e) => setPlaceKind(e.target.value as PlaceKind)} className={inputClass}>
          <option value="hem">Hem</option>
          <option value="jobb">Jobb</option>
          <option value="skola">Skola</option>
          <option value="annat">Annat</option>
        </select>
      )}
      <div className="flex items-center gap-2">
        <input
          aria-label={q.prompt}
          type={q.kind === "number" ? "number" : "text"}
          inputMode={q.kind === "number" ? "numeric" : undefined}
          min={q.min}
          max={q.max}
          value={text}
          placeholder={q.placeholder}
          onChange={(e) => setText(e.target.value)}
          className={q.kind === "number" ? "min-h-11 w-28 rounded-lg border border-sand-300 bg-white px-3 text-base" : inputClass}
        />
        {q.unit && <span className="text-ink-soft">{q.unit}</span>}
      </div>
      <button type="submit" disabled={!canSubmit} className="min-h-11 rounded-xl bg-forest-600 px-4 font-semibold text-white disabled:opacity-50">
        Svara
      </button>
    </form>
  );
}

/** Scripted interview: fixed questions, one at a time, no AI. */
function ScriptedInterview({ onClose }: { onClose: () => void }) {
  const { state, update } = useApp();
  const q = nextQuestion(state);
  const progress = interviewProgress(state);

  useEffect(() => {
    if (!q && !state.profile.interviewDone) update(finishInterview);
  }, [q, state.profile.interviewDone, update]);

  if (!q) {
    return (
      <div className="space-y-3">
        <p className="rounded-2xl bg-forest-50 p-4 text-forest-900">Klart, tack! Du kan se och ändra allt under Redigera profil. Det du hoppade över kan du fylla i senare.</p>
        <button type="button" onClick={onClose} className="btn-secondary">
          Stäng intervjun
        </button>
      </div>
    );
  }

  const needsConsent = q.sensitive && !state.consent.sensitive && !state.consent.asked;

  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1 text-sm text-ink-soft" aria-live="polite">
          Fråga {Math.min(progress.done + 1, progress.total)} av ungefär {progress.total}
        </p>
        <ProgressBar value={progress.total ? progress.done / progress.total : 0} label="Intervjuns framsteg" size="sm" />
      </div>
      <h3 className="text-lg font-semibold">{q.prompt}</h3>
      {q.help && <p className="text-sm text-ink-soft">{q.help}</p>}
      {needsConsent ? (
        <ConsentCard onAccept={() => update(giveConsent)} onDecline={() => update(declineConsent)} />
      ) : (
        <>
          <QuestionForm key={q.id} q={q} state={state} onAnswer={(v) => update((s) => answerQuestion(s, q.id, v))} />
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" onClick={() => update((s) => skipQuestion(s, q.id))} className="btn-secondary">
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
              Avsluta intervjun
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Picks the interview by AI mode. Claude: chat with the intervju-profil skill. Other modes: scripted questions. */
export default function InterviewPanel({ onClose }: { onClose: () => void }) {
  const ai = useAi();
  const [forceScripted, setForceScripted] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const useClaude = ai.mode === "claude" && !forceScripted;

  return (
    <div className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
      {useClaude ? (
        <AiInterview
          adapter={ai.adapter}
          onClose={onClose}
          onFallback={(why) => {
            setNote(why);
            setForceScripted(true);
          }}
          onUseScripted={() => setForceScripted(true)}
        />
      ) : (
        <>
          <p className="rounded-lg bg-sand-100 p-2 text-sm" role="status">
            {note ??
              (ai.mode === "simulated"
                ? "Simulerat: förskrivna frågor i fast ordning. Ingen AI används."
                : `Läget ${ai.modeLabel} använder de förskrivna frågorna (simulerat). Intervju med AI finns i Claude-läget.`)}
          </p>
          <ScriptedInterview onClose={onClose} />
        </>
      )}
    </div>
  );
}
