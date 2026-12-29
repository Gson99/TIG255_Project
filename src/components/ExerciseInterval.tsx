import { useId } from "react";
import { EXERCISE_INTERVALS, setExerciseInterval } from "../logic/exerciseReminder";
import { livesAlone } from "../logic/solo";
import { useApp } from "../state/AppStateContext";
import type { ExerciseInterval as Months } from "../types";

/** "Ändra hur ofta" on the reminder card leads here. */
export const INTERVAL_ID = "paminnelse-val";

/** How often the house reminds about an exercise. */
export default function ExerciseInterval() {
  const { state, update } = useApp();
  const hintId = useId();

  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <label htmlFor={INTERVAL_ID} className="text-sm text-ink-soft">
        Påminn om att öva
      </label>
      <select
        id={INTERVAL_ID}
        aria-describedby={hintId}
        value={state.exercise.everyMonths}
        onChange={(e) => update((s) => setExerciseInterval(s, Number(e.target.value) as Months))}
        className="min-h-11 rounded-xl border border-sand-300 bg-white px-2 text-sm"
      >
        {EXERCISE_INTERVALS.map((i) => (
          <option key={i.months} value={i.months}>
            {i.label}
          </option>
        ))}
      </select>
      <p id={hintId} className="w-full text-sm text-ink-soft">
        Lampan i huset påminner när {livesAlone(state) ? "du" : "ni"} öppnar appen.
      </p>
    </div>
  );
}
