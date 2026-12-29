import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import type { AppState, ExerciseState } from "../types";
import {
  addDays,
  addMonths,
  cancelPlan,
  completePlan,
  isExerciseDue,
  lastDoneText,
  localDate,
  localDateTime,
  markExercised,
  passedPlan,
  planExercise,
  postponePlan,
  setExerciseInterval,
  snooze,
} from "./exerciseReminder";

const NOW = new Date(2026, 11, 29, 12, 0);

function state(exercise: Partial<ExerciseState> = {}, inventory: AppState["inventory"] = { water: 9, food: 3 }): AppState {
  return { ...defaultState, inventory, exercise: { ...defaultState.exercise, ...exercise } };
}

const due = (s: AppState, now = NOW) => isExerciseDue(s, now);

describe("datum", () => {
  it("räknar i lokal tid, inte UTC", () => {
    expect(localDate(new Date(2027, 0, 1, 0, 5))).toBe("2027-01-01");
    expect(localDateTime(new Date(2027, 0, 1, 23, 55))).toBe("2027-01-01T23:55");
  });

  it.each([
    ["2027-01-31", 1, "2027-02-28"],
    ["2028-01-31", 1, "2028-02-29"],
    ["2028-02-29", 12, "2029-02-28"],
    ["2026-11-30", 3, "2027-02-28"],
    ["2026-08-31", 6, "2027-02-28"],
    ["2026-12-29", 1, "2027-01-29"],
  ])("%s + %i månader = %s", (date, months, expected) => {
    expect(addMonths(date, months)).toBe(expected);
  });

  it("en vecka över årsskiftet", () => {
    expect(addDays("2026-12-29", 7)).toBe("2027-01-05");
  });
});

describe("isExerciseDue", () => {
  it("aldrig övat: först när både vatten och mat är ifyllda (0 räknas)", () => {
    expect(due(state({}, {}))).toBe(false);
    expect(due(state({}, { water: 9 }))).toBe(false);
    expect(due(state({}, { food: 3 }))).toBe(false);
    expect(due(state({}, { water: 0, food: 0 }))).toBe(true);
  });

  it("dags på dagen då intervallet har gått, inte dagen före", () => {
    const s = state({ lastDone: "2026-09-29" });
    expect(due(s, new Date(2026, 11, 28, 23, 59))).toBe(false);
    expect(due(s, new Date(2026, 11, 29, 0, 1))).toBe(true);
  });

  it("månadsslut kläms", () => {
    const s = state({ lastDone: "2027-01-31", everyMonths: 1 });
    expect(due(s, new Date(2027, 1, 27))).toBe(false);
    expect(due(s, new Date(2027, 1, 28))).toBe(true);
  });

  it("av: aldrig dags", () => {
    expect(due(state({ everyMonths: 0 }))).toBe(false);
    expect(due(state({ everyMonths: 0, lastDone: "2000-01-01" }))).toBe(false);
  });

  it("snooze gäller till och med dagen före", () => {
    expect(due(state({ snoozedUntil: "2026-12-30" }))).toBe(false);
    expect(due(state({ snoozedUntil: "2026-12-29" }))).toBe(true);
  });

  it("planerad framåt stoppar påminnelsen, en passerad gör det inte", () => {
    const ahead = state({ planned: { activity: "middag", at: "2026-12-29T12:01" } });
    expect(due(ahead)).toBe(false);
    expect(passedPlan(ahead.exercise, NOW)).toBeNull();
    const gone = state({ planned: { activity: "middag", at: "2026-12-29T12:00" } });
    expect(due(gone)).toBe(true);
    expect(passedPlan(gone.exercise, NOW)).toEqual(gone.exercise.planned);
  });
});

describe("ändringar", () => {
  it("markExercised sätter datum och rensar snooze", () => {
    const s = markExercised(state({ snoozedUntil: "2027-01-05" }), NOW);
    expect(s.exercise).toEqual({ lastDone: "2026-12-29", snoozedUntil: null, everyMonths: 3, planned: null });
    expect(due(s)).toBe(false);
  });

  it.each([
    ["2026-12-01T18:00", false],
    ["2026-12-29T11:00", false],
    ["2026-12-29T18:00", true],
    ["2026-12-30T18:00", true],
  ])("markExercised med plan %s: kvar = %s", (at, kept) => {
    const s = markExercised(state({ planned: { activity: "middag", at } }), NOW);
    expect(s.exercise.planned !== null).toBe(kept);
  });

  it("snooze en vecka, intervall, planera och ta bort", () => {
    expect(snooze(state(), NOW).exercise.snoozedUntil).toBe("2027-01-05");
    expect(setExerciseInterval(state(), 6).exercise.everyMonths).toBe(6);
    const planned = planExercise(state(), "ficklampa", "2027-01-08T18:00");
    expect(planned.exercise.planned).toEqual({ activity: "ficklampa", at: "2027-01-08T18:00" });
    expect(cancelPlan(planned).exercise.planned).toBeNull();
  });
});

describe("svar på en passerad plan", () => {
  const planned = { activity: "middag", at: "2026-12-20T18:00" };

  it.each([
    [null, "2026-12-20"],
    ["2026-12-01", "2026-12-20"],
    ["2026-12-25", "2026-12-25"],
    ["2099-01-01", "2026-12-20"],
  ])("Ja med lastDone %s ger %s", (lastDone, expected) => {
    const s = completePlan(state({ lastDone, planned, snoozedUntil: "2027-01-02" }), NOW);
    expect(s.exercise).toEqual({ lastDone: expected, snoozedUntil: null, everyMonths: 3, planned: null });
  });

  it("Inte än: planen bort och en veckas vila", () => {
    const s = postponePlan(state({ planned }), NOW);
    expect(s.exercise).toMatchObject({ planned: null, snoozedUntil: "2027-01-05", lastDone: null });
    expect(due(s)).toBe(false);
    expect(due(s, new Date(2027, 0, 5, 8))).toBe(true);
  });
});

describe("omställd klocka", () => {
  it("snooze mer än 7 dagar fram ignoreras", () => {
    expect(due(state({ snoozedUntil: "2027-01-05" }))).toBe(false);
    expect(due(state({ snoozedUntil: "2027-01-06" }))).toBe(true);
  });
});

describe("lastDoneText", () => {
  it.each([
    ["2026-12-29", "Du övade idag"],
    ["2026-12-28", "Du övade igår"],
    ["2026-12-26", "Du övade för 3 dagar sedan"],
    ["2026-12-22", "Du övade för 1 vecka sedan"],
    ["2026-12-08", "Du övade för 3 veckor sedan"],
    ["2026-11-29", "Du övade för 1 månad sedan"],
    ["2026-07-29", "Du övade för 5 månader sedan"],
    ["2025-12-29", "Du övade för 1 år sedan"],
    ["2023-12-29", "Du övade för 3 år sedan"],
  ])("%s", (lastDone, text) => {
    expect(lastDoneText(lastDone, NOW, true)).toBe(text);
  });

  it("ni för flera", () => {
    expect(lastDoneText("2026-12-29", NOW, false)).toBe("Ni övade idag");
  });
});
