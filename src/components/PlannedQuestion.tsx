import { findActivity } from "../logic/calendar";
import { completePlan, postponePlan } from "../logic/exerciseReminder";
import { useApp } from "../state/AppStateContext";
import type { PlannedExercise } from "../types";

/** Asked calmly after the planned time. */
export default function PlannedQuestion({ planned, onAnswered }: { planned: PlannedExercise; onAnswered: () => void }) {
  const { update } = useApp();
  const name = findActivity(planned.activity)?.name;

  return (
    <div className="space-y-2">
      <p className="font-medium">Blev övningen ”{name}” av?</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            update((s) => completePlan(s, new Date()));
            onAnswered();
          }}
          className="btn-secondary"
        >
          Ja
        </button>
        <button
          type="button"
          onClick={() => {
            update((s) => postponePlan(s, new Date()));
            onAnswered();
          }}
          className="btn-secondary"
        >
          Inte än
        </button>
      </div>
    </div>
  );
}
