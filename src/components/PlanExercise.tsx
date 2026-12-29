import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CalendarPlus, Download } from "lucide-react";
import { ACTIVITIES, buildIcs, defaultExerciseTime, findActivity, swedishDateTime, type Activity } from "../logic/calendar";
import { addMonths, cancelPlan, localDate, localDateTime, passedPlan, planExercise } from "../logic/exerciseReminder";
import { useApp } from "../state/AppStateContext";
import { useRerenderOnReturn } from "../state/useRerenderOnReturn";
import ExerciseInterval from "./ExerciseInterval";
import PlannedQuestion from "./PlannedQuestion";

function downloadIcs(activity: Activity, at: string): void {
  const url = URL.createObjectURL(new Blob([buildIcs(activity, at, new Date())], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `ovning-${at.slice(0, 10)}.ics`;
  link.click();
  // Not at once: some mobile browsers read the file long after the click.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** "Planera en övning": puts an exercise in the phone's calendar. No account and no notifications from the app. */
export default function PlanExercise() {
  const { state } = useApp();
  useRerenderOnReturn();
  const now = new Date();
  const { planned } = state.exercise;
  const passed = passedPlan(state.exercise, now);
  const activity = planned ? findActivity(planned.activity) : undefined;
  const heading = useRef<HTMLHeadingElement>(null);
  // Set when the part with the focused button is about to be replaced.
  const refocus = useRef(false);
  const keepFocus = () => {
    refocus.current = true;
  };

  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    heading.current?.focus({ preventScroll: true });
  }, [planned]);

  return (
    <div className="space-y-3">
      <h3 ref={heading} tabIndex={-1} className="text-lg font-semibold text-forest-900">
        Planera en övning
      </h3>
      {passed ? (
        <PlannedQuestion planned={passed} onAnswered={keepFocus} />
      ) : planned && activity ? (
        <Planned activity={activity} at={planned.at} onRemove={keepFocus} />
      ) : (
        <PlanForm onPlanned={keepFocus} />
      )}
      <ExerciseInterval />
    </div>
  );
}

function Planned({ activity, at, onRemove }: { activity: Activity; at: string; onRemove: () => void }) {
  const { update } = useApp();

  return (
    <div className="space-y-2">
      <p role="status">
        Planerad övning: <strong>{activity.name}</strong>, {swedishDateTime(at)}.
      </p>
      <p className="text-sm">
        Öppna filen för att spara den i kalendern. Appen kan inte se om den har sparats. Kontrollera att kalendern har en
        påminnelse.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => downloadIcs(activity, at)} className="btn-secondary">
          <Download size={18} aria-hidden="true" /> Ladda ner igen
        </button>
        <button
          type="button"
          onClick={() => {
            onRemove();
            update(cancelPlan);
          }}
          className="btn-secondary"
        >
          Ta bort planen
        </button>
      </div>
      <p className="text-sm text-ink-soft">Tar du bort planen ligger en sparad händelse kvar i kalendern tills den tas bort där.</p>
    </div>
  );
}

const FIELD = "min-h-11 w-full min-w-0 rounded-xl border border-sand-300 bg-white px-3 text-base";

function PlanForm({ onPlanned }: { onPlanned: () => void }) {
  const { update } = useApp();
  const id = useId();
  const [activityId, setActivityId] = useState(ACTIVITIES[0].id);
  const [date, setDate] = useState(() => defaultExerciseTime(new Date()).date);
  const [time, setTime] = useState(() => defaultExerciseTime(new Date()).time);
  const [error, setError] = useState("");
  const today = localDate(new Date());
  const latest = addMonths(today, 24);

  function submit(e: FormEvent) {
    e.preventDefault();
    const activity = findActivity(activityId);
    const at = `${date}T${time}`;
    if (!activity || !date || !time) return setError("Välj både datum och tid.");
    // Browsers accept up to six digits for the year.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > latest) return setError("Kontrollera året. Välj ett datum inom två år.");
    if (at <= localDateTime(new Date())) return setError("Den tiden har redan passerat. Välj en senare.");
    downloadIcs(activity, at);
    onPlanned();
    update((s) => planExercise(s, activity.id, at));
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-2">
      <p className="text-sm text-ink-soft">En fil laddas ner. Öppna den för att spara övningen i kalendern.</p>
      <label className="block text-sm text-ink-soft">
        Övning
        <select value={activityId} onChange={(e) => setActivityId(e.target.value)} className={`${FIELD} mt-1 text-ink`}>
          {ACTIVITIES.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      {/* Wraps to two rows with large text. */}
      <div className="flex flex-wrap gap-2">
        <label className="min-w-36 flex-1 text-sm text-ink-soft">
          Datum
          <input type="date" value={date} min={today} max={latest} onChange={(e) => setDate(e.target.value)} className={`${FIELD} mt-1 text-ink`} />
        </label>
        <label className="min-w-28 flex-1 text-sm text-ink-soft">
          Tid
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={`${FIELD} mt-1 text-ink`} />
        </label>
      </div>
      <p id={`${id}-fel`} role="alert" className="text-sm text-red-800">
        {error}
      </p>
      <button type="submit" className="btn-secondary w-full justify-center">
        <CalendarPlus size={18} aria-hidden="true" /> Skapa fil till kalendern
      </button>
    </form>
  );
}
