// Dates around midnight, daylight saving and a changed clock, and random sequences of choices.
// Everything outside the "tidszoner" block must pass whatever TZ the machine has.
import { afterAll, describe, expect, it, vi } from "vitest";
import { defaultState } from "../state/defaultState";
import { migrateState } from "../state/migrate";
import type { AppState, ExerciseInterval, ExerciseState } from "../types";
import {
  addDays,
  addMonths,
  cancelPlan,
  isExerciseDue,
  lastDoneText,
  localDate,
  localDateTime,
  markExercised,
  passedPlan,
  planExercise,
  setExerciseInterval,
  SNOOZE_DAYS,
  snooze,
} from "./exerciseReminder";

const state = (exercise: Partial<ExerciseState> = {}): AppState => ({
  ...defaultState,
  inventory: { water: 9, food: 3 },
  exercise: { ...defaultState.exercise, ...exercise },
});

describe("tidszoner och sommartid", () => {
  afterAll(() => void vi.unstubAllEnvs());

  it.each(["Europe/Stockholm", "America/Los_Angeles", "Asia/Tokyo", "Pacific/Kiritimati", "America/Santiago"])("%s", (zone) => {
    vi.stubEnv("TZ", zone);
    // Every day in 2027 and 2028, just after and just before midnight: the date is the local one,
    // a week of snooze is seven calendar days, and the reminder returns on the morning of day seven.
    for (let i = 0; i < 731; i++) {
      const morning = new Date(2027, 0, 1 + i, 0, 1);
      const night = new Date(2027, 0, 1 + i, 23, 59);
      const date = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
      expect(localDate(night)).toBe(date);
      // Santiago skips midnight itself, but 00:01 then moves to 01:01 on the same date.
      expect(localDate(morning)).toBe(date);
      const s = snooze(state(), night);
      expect(s.exercise.snoozedUntil).toBe(addDays(date, SNOOZE_DAYS));
      expect(isExerciseDue(s, new Date(2027, 0, 1 + i + SNOOZE_DAYS - 1, 23, 59))).toBe(false);
      expect(isExerciseDue(s, new Date(2027, 0, 1 + i + SNOOZE_DAYS, 0, 1))).toBe(true);
    }
  });

  it("Stockholm: en plan runt omställningen passeras vid rätt klockslag", () => {
    vi.stubEnv("TZ", "Europe/Stockholm");
    const spring = state({ planned: { activity: "middag", at: "2027-03-28T02:30" } }).exercise;
    expect(passedPlan(spring, new Date(Date.UTC(2027, 2, 28, 0, 59)))).toBeNull(); // 01:59
    expect(passedPlan(spring, new Date(Date.UTC(2027, 2, 28, 1, 0)))).not.toBeNull(); // 03:00
    const autumn = state({ planned: { activity: "middag", at: "2027-10-31T03:00" } }).exercise;
    expect(passedPlan(autumn, new Date(Date.UTC(2027, 9, 31, 1, 59)))).toBeNull(); // second 02:59
    expect(passedPlan(autumn, new Date(Date.UTC(2027, 9, 31, 2, 0)))).not.toBeNull(); // 03:00
    expect(localDateTime(new Date(Date.UTC(2027, 2, 27, 23, 0)))).toBe("2027-03-28T00:00");
  });
});

describe("månader", () => {
  it("varje dag i fyra år: rätt månad, dagen klämd, aldrig bakåt", () => {
    let previous: Record<number, string> = {};
    for (let i = 0; i < 1461; i++) {
      const date = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
      const [y, m, d] = date.split("-").map(Number);
      for (const n of [1, 3, 6]) {
        const result = addMonths(date, n);
        const [ry, rm, rd] = result.split("-").map(Number);
        expect((ry - y) * 12 + rm - m).toBe(n);
        const lastDay = new Date(Date.UTC(ry, rm, 0)).getUTCDate();
        expect(rd).toBe(Math.min(d, lastDay));
        if (previous[n]) expect(result >= previous[n]).toBe(true);
        previous[n] = result;
      }
    }
  });

  it("texten säger minst intervallet när påminnelsen kommer", () => {
    for (let i = 0; i < 1461; i++) {
      const lastDone = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
      for (const n of [1, 3, 6]) {
        const [y, m, d] = addMonths(lastDone, n).split("-").map(Number);
        const unit = n === 1 ? "månad" : "månader";
        expect(lastDoneText(lastDone, new Date(y, m - 1, d, 12), true)).toBe(`Du övade för ${n} ${unit} sedan`);
      }
    }
  });
});

describe("klockan har ställts om", () => {
  const NOW = new Date(2026, 11, 29, 12);

  it("lastDone i framtiden: ingen text, och påminnelsen tystnar inte", () => {
    for (const lastDone of ["2026-12-30", "2027-03-01", "2099-01-01"]) {
      expect(lastDoneText(lastDone, NOW, true)).toBeNull();
      expect(isExerciseDue(state({ lastDone }), NOW)).toBe(true);
    }
  });

  it("en ny övning eller ett nytt snooze rättar till framtida datum", () => {
    expect(markExercised(state({ lastDone: "2099-01-01", snoozedUntil: "2099-01-08" }), NOW).exercise).toMatchObject({
      lastDone: "2026-12-29",
      snoozedUntil: null,
    });
    expect(snooze(state({ snoozedUntil: "2099-01-08" }), NOW).exercise.snoozedUntil).toBe("2027-01-05");
  });
});

describe("slumpade följder", () => {
  it("2000 steg: reglerna håller och varje läge överlever omladdning", () => {
    let seed = 7;
    const random = (n: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return Math.floor((seed / 2 ** 32) * n);
    };
    let s = state();
    let clock = new Date(2026, 11, 29, 12);
    for (let step = 0; step < 2000; step++) {
      // Mostly forward, sometimes the clock is moved back.
      clock = new Date(clock.getTime() + (random(20) === 0 ? -1 : 1) * random(20 * 24 * 60) * 60_000);
      const today = localDate(clock);
      const before = s;
      const action = random(7);
      const note = `steg ${step}, val ${action}, ${localDateTime(clock)}`;
      if (action === 0) {
        s = markExercised(s, clock);
        expect(s.exercise.lastDone, note).toBe(today);
        expect(isExerciseDue(s, clock), note).toBe(false);
        expect(passedPlan(s.exercise, clock), note).toBeNull();
      } else if (action === 1) {
        s = snooze(s, clock);
        expect(isExerciseDue(s, clock), note).toBe(false);
      } else if (action === 2) {
        s = setExerciseInterval(s, [0, 1, 3, 6][random(4)] as ExerciseInterval);
      } else if (action === 3) {
        const at = localDateTime(new Date(clock.getTime() + (random(60 * 24 * 40) - 60 * 24 * 10) * 60_000));
        s = planExercise(s, "middag", at);
        if (at > localDateTime(clock)) expect(isExerciseDue(s, clock), note).toBe(false);
      } else if (action === 4) {
        s = cancelPlan(s);
      }
      const { everyMonths, planned, lastDone, snoozedUntil } = s.exercise;
      if (everyMonths === 0) expect(isExerciseDue(s, clock), note).toBe(false);
      expect(passedPlan(s.exercise, clock) !== null, note).toBe(planned !== null && planned.at <= localDateTime(clock));
      const expected =
        everyMonths !== 0 &&
        !(snoozedUntil && snoozedUntil > today && snoozedUntil <= addDays(today, SNOOZE_DAYS)) &&
        !(planned && planned.at > localDateTime(clock)) &&
        (!lastDone || lastDone > today || today >= addMonths(lastDone, everyMonths));
      expect(isExerciseDue(s, clock), note).toBe(expected);
      if (action <= 4) expect(before.exercise, note).not.toBe(s.exercise);
      expect(migrateState(JSON.parse(JSON.stringify(s))).exercise, note).toEqual(s.exercise);
    }
  });

  it("ändringarna muterar inte indata", () => {
    const s = state({ planned: { activity: "middag", at: "2026-12-01T18:00" } });
    const copy = JSON.stringify(s);
    const now = new Date(2026, 11, 29);
    markExercised(s, now);
    snooze(s, now);
    cancelPlan(s);
    planExercise(s, "ficklampa", "2027-01-01T18:00");
    setExerciseInterval(s, 0);
    expect(JSON.stringify(s)).toBe(copy);
  });
});
