import { useEffect, useRef, useState } from "react";
import { findActivity, swedishDateTime } from "../logic/calendar";
import { isExerciseDue, lastDoneText, passedPlan, snooze } from "../logic/exerciseReminder";
import { livesAlone } from "../logic/solo";
import { useApp } from "../state/AppStateContext";
import PlannedQuestion from "./PlannedQuestion";

type Props = {
  onStart: () => void;
  /** Moves keyboard focus somewhere that stays, when the card's buttons disappear. */
  onLeave: () => void;
  /** Opens the setting for how often, under "Planera en övning". */
  onChangeInterval?: () => void;
};

const LINK = "min-h-11 px-1 font-medium underline underline-offset-2";

/** Under the drawing: the reminder when it is time, otherwise at most two quiet lines. */
export default function ExerciseReminderCard({ onStart, onLeave, onChangeInterval }: Props) {
  const { state, update } = useApp();
  const now = new Date();
  const passed = passedPlan(state.exercise, now);
  const [snoozed, setSnoozed] = useState(false);
  const confirmation = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (snoozed) confirmation.current?.focus({ preventScroll: true });
  }, [snoozed]);

  if (passed) {
    return (
      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
        <PlannedQuestion planned={passed} onAnswered={onLeave} />
      </div>
    );
  }
  if (snoozed) {
    return (
      <p ref={confirmation} tabIndex={-1} className="mt-3 text-sm text-ink-soft">
        Okej. Lampan påminner igen om en vecka.
      </p>
    );
  }
  if (!isExerciseDue(state, now)) return <QuietLines now={now} />;

  return (
    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-950">
      <p className="text-sm font-semibold" role="status">
        Lampan påminner. Dags för en kort övning?
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm">
        <button type="button" onClick={onStart} className="btn-secondary">
          Gör en kort övning
        </button>
        <button
          type="button"
          onClick={() => {
            setSnoozed(true);
            update((s) => snooze(s, new Date()));
          }}
          className={LINK}
        >
          Påminn om en vecka
        </button>
        {onChangeInterval && (
          <button type="button" onClick={onChangeInterval} className="min-h-7 px-1 text-xs underline underline-offset-2">
            Ändra hur ofta
          </button>
        )}
      </div>
    </div>
  );
}

/** The last exercise and the next planned one. */
function QuietLines({ now }: { now: Date }) {
  const { state } = useApp();
  const { lastDone, planned } = state.exercise;
  const done = lastDone ? lastDoneText(lastDone, now, livesAlone(state)) : null;
  const activity = planned ? findActivity(planned.activity) : undefined;

  return (
    <>
      {done && <p className="mt-2 text-sm text-ink-soft">{done}.</p>}
      {planned && activity && (
        <p className="mt-2 text-sm text-ink-soft">
          Planerad övning: {activity.name}, {swedishDateTime(planned.at)}.
        </p>
      )}
    </>
  );
}
