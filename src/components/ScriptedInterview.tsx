import { useEffect, useId, useState } from "react";
import { useApp } from "../state/AppStateContext";
import { declineConsent, giveConsent } from "../logic/profile";
import { answerQuestion, finishInterview, interviewProgress, nextQuestion, skipQuestion, type AnswerValue, type InterviewQuestion } from "../logic/interview";
import type { PlaceKind } from "../types";
import ConsentCard from "./ConsentCard";

const PLACE_KINDS: { value: PlaceKind; label: string }[] = [
  { value: "hem", label: "Hemma" },
  { value: "jobb", label: "Jobb" },
  { value: "skola", label: "Skola eller förskola" },
  { value: "annat", label: "Annat" },
];

const BIG = "min-h-12 rounded-xl border border-forest-300 bg-white px-4 text-lg font-medium text-forest-900 hover:bg-forest-50";

function Question({ q, onAnswer }: { q: InterviewQuestion; onAnswer: (v: AnswerValue) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [place, setPlace] = useState<PlaceKind>("hem");
  useEffect(() => setText(""), [q.id]);

  if (q.kind === "yesno") {
    return (
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={BIG} onClick={() => onAnswer(true)}>
          Ja
        </button>
        <button type="button" className={BIG} onClick={() => onAnswer(false)}>
          Nej
        </button>
      </div>
    );
  }
  if (q.kind === "choice") {
    return (
      <div className="grid gap-2 sm:grid-cols-3">
        {q.options?.map((o) => (
          <button key={o.value} type="button" className={BIG} onClick={() => onAnswer(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    );
  }
  const isNumber = q.kind === "number";
  const ready = text.trim() !== "" && (!isNumber || !Number.isNaN(Number(text.replace(",", "."))));
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        if (q.kind === "place") onAnswer({ kind: place, description: text });
        else onAnswer(isNumber ? Number(text.replace(",", ".")) : text);
      }}
    >
      {q.kind === "place" && (
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Typ av plats">
          {PLACE_KINDS.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={place === p.value}
              onClick={() => setPlace(p.value)}
              className={`min-h-11 rounded-xl border px-3 font-medium ${place === p.value ? "border-forest-600 bg-forest-600 text-white" : "border-sand-300 bg-white"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
      <label htmlFor={id} className="sr-only">
        {q.prompt}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          inputMode={isNumber ? "numeric" : undefined}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={q.placeholder ?? (q.kind === "place" ? "Område eller ort, till exempel Angered centrum" : isNumber ? "Skriv en siffra" : "")}
          className="min-h-12 flex-1 rounded-xl border border-sand-300 bg-white px-3 text-lg"
        />
        {q.unit && <span className="self-center text-ink-soft">{q.unit}</span>}
      </div>
      <button type="submit" disabled={!ready} className="min-h-12 w-full rounded-xl bg-forest-600 font-semibold text-white disabled:opacity-50">
        Spara svaret
      </button>
    </form>
  );
}

/**
 * The interview with fixed questions and big buttons. Works without AI and is used when the AI is slow or missing
 * (persona test 2026-12-17). Every answer is saved at once on this device, and every question can be skipped.
 */
export default function ScriptedInterview({ onClose }: { onClose: () => void }) {
  const { state, update } = useApp();
  const q = nextQuestion(state);
  const progress = interviewProgress(state);

  if (!q) {
    return (
      <div className="space-y-3">
        <p className="rounded-xl bg-forest-50 p-3 text-forest-900">Tack! Profilen är sparad. Under Viktigast just nu ser du vad som saknas.</p>
        <button type="button" onClick={onClose} className="min-h-12 w-full rounded-xl bg-forest-600 font-semibold text-white">
          Visa vad som saknas
        </button>
      </div>
    );
  }

  const needsConsent = q.sensitive && !state.consent.asked;

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-soft">
        {/* No "av N": the number of questions grows with the group (persona test: "13, 22, 18" was confusing). */}
        Fråga {progress.done + 1}. Svaren sparas direkt, bara på den här enheten. Du kan sluta när du vill.
      </p>
      <p className="text-lg font-semibold">{q.prompt}</p>
      {q.help && <p className="text-sm text-ink-soft">{q.help}</p>}
      {needsConsent ? (
        <ConsentCard onAccept={() => update(giveConsent)} onDecline={() => update((s) => skipQuestion(declineConsent(s), q.id))} />
      ) : (
        <Question q={q} onAnswer={(v) => update((s) => answerQuestion(s, q.id, v))} />
      )}
      <div className="flex flex-wrap gap-2">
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
          Klar för nu
        </button>
      </div>
    </div>
  );
}
