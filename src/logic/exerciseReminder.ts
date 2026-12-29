// "Dags att öva?": when the house reminds about a short exercise. Pure date arithmetic, no AI.
// All dates are local calendar dates ("ÅÅÅÅ-MM-DD"), never UTC, and `now` is always passed in.
import type { AppState, ExerciseInterval, ExerciseState, PlannedExercise } from "../types";

export const EXERCISE_INTERVALS: { months: ExerciseInterval; label: string }[] = [
  { months: 0, label: "Aldrig" },
  { months: 1, label: "Varje månad" },
  { months: 3, label: "Var tredje månad" },
  { months: 6, label: "Var sjätte månad" },
];

export const SNOOZE_DAYS = 7;

const pad = (n: number) => String(n).padStart(2, "0");

export function localDate(now: Date): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** "ÅÅÅÅ-MM-DDTHH:mm" in local time. Strings in this form sort in time order. */
export function localDateTime(now: Date): string {
  return `${localDate(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/** Calendar arithmetic is done in UTC, where every day is 24 hours. */
function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y, m - 1, d];
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = parts(date);
  return fromUtc(Date.UTC(y, m, d + days));
}

/** The day is clamped to the end of the month: 31 January + 1 month is the last of February. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = parts(date);
  const lastDay = new Date(Date.UTC(y, m + months + 1, 0)).getUTCDate();
  return fromUtc(Date.UTC(y, m + months, Math.min(d, lastDay)));
}

/** A date ahead of today means that the clock has been changed. It must not silence the reminder for years. */
function pastDate(date: string | null, today: string): string | null {
  return date !== null && date <= today ? date : null;
}

export function isExerciseDue(state: Pick<AppState, "exercise" | "inventory">, now: Date): boolean {
  const { snoozedUntil, everyMonths, planned } = state.exercise;
  const today = localDate(now);
  const lastDone = pastDate(state.exercise.lastDone, today);
  if (everyMonths === 0) return false;
  // A snooze is never longer than a week, so a later date is left over from a changed clock.
  if (snoozedUntil !== null && snoozedUntil > today && snoozedUntil <= addDays(today, SNOOZE_DAYS)) return false;
  if (planned !== null && planned.at > localDateTime(now)) return false;
  // Never practised: not until the basics are filled in, so that a new user is not met by a reminder.
  if (lastDone === null) return state.inventory.water !== undefined && state.inventory.food !== undefined;
  return today >= addMonths(lastDone, everyMonths);
}

/** The planned exercise whose time has passed, so that the app can ask how it went. */
export function passedPlan(exercise: ExerciseState, now: Date): PlannedExercise | null {
  const { planned } = exercise;
  return planned !== null && planned.at <= localDateTime(now) ? planned : null;
}

function withExercise(state: AppState, patch: Partial<ExerciseState>): AppState {
  return { ...state, exercise: { ...state.exercise, ...patch } };
}

/** A plan for later, also later today, is kept. One whose time has passed is done with. */
export function markExercised(state: AppState, now: Date): AppState {
  return withExercise(state, {
    lastDone: localDate(now),
    snoozedUntil: null,
    planned: passedPlan(state.exercise, now) ? null : state.exercise.planned,
  });
}

/** "Ja, it happened": counted on the day it was planned, unless a later exercise is already noted. */
export function completePlan(state: AppState, now: Date): AppState {
  const { planned, lastDone } = state.exercise;
  if (!planned) return state;
  const day = planned.at.slice(0, 10);
  const earlier = pastDate(lastDone, localDate(now));
  return withExercise(state, { lastDone: earlier !== null && earlier > day ? earlier : day, snoozedUntil: null, planned: null });
}

/** "Inte än": the plan is removed and the reminder waits a week. */
export function postponePlan(state: AppState, now: Date): AppState {
  return snooze(cancelPlan(state), now);
}

export function snooze(state: AppState, now: Date): AppState {
  return withExercise(state, { snoozedUntil: addDays(localDate(now), SNOOZE_DAYS) });
}

export function setExerciseInterval(state: AppState, everyMonths: ExerciseInterval): AppState {
  return withExercise(state, { everyMonths });
}

export function planExercise(state: AppState, activity: string, at: string): AppState {
  return withExercise(state, { planned: { activity, at } });
}

export function cancelPlan(state: AppState): AppState {
  return withExercise(state, { planned: null });
}

function ago(lastDone: string, today: string): string {
  const [y, m, d] = parts(lastDone);
  const [ty, tm, td] = parts(today);
  const days = Math.round((Date.UTC(ty, tm, td) - Date.UTC(y, m, d)) / 86_400_000);
  if (days === 0) return "idag";
  if (days === 1) return "igår";
  if (days < 7) return `för ${days} dagar sedan`;
  let months = (ty - y) * 12 + (tm - m);
  if (addMonths(lastDone, months) > today) months -= 1;
  if (months < 1) {
    const weeks = Math.floor(days / 7);
    return `för ${weeks} ${weeks === 1 ? "vecka" : "veckor"} sedan`;
  }
  if (months < 12) return `för ${months} ${months === 1 ? "månad" : "månader"} sedan`;
  return `för ${Math.floor(months / 12)} år sedan`;
}

/** null for a date ahead of today (changed clock). */
export function lastDoneText(lastDone: string, now: Date, solo: boolean): string | null {
  const today = localDate(now);
  return lastDone > today ? null : `${solo ? "Du" : "Ni"} övade ${ago(lastDone, today)}`;
}
