// Broken saved values, one field at a time. A broken field must not take the others with it.
import { describe, expect, it } from "vitest";
import { defaultState } from "./defaultState";
import { migrateState } from "./migrate";

const good = { lastDone: "2026-12-01", snoozedUntil: "2027-01-05", everyMonths: 6, planned: { activity: "middag", at: "2027-01-08T18:00" } };
const load = (exercise: unknown, version = 2) => migrateState({ version, exercise }).exercise;
const BAD: unknown[] = [undefined, null, true, 0, -1, 1e20, NaN, "", "3", " ", "idag", [], ["2027-01-08"], {}, { toString: () => "2027-01-08" }];
const BAD_DATES = [...BAD, "2027-1-8", "2027-01-08 ", " 2027-01-08", "2027-01-08\n", "2027-00-01", "2027-01-00", "2027-04-31", "2100-02-29", "20270-01-01", "2027-01-08T00:00", "２０２７-０１-０８"];

describe("migrateState: trasig exercise", () => {
  it.each(["lastDone", "snoozedUntil"] as const)("%s", (field) => {
    for (const value of BAD_DATES) expect(load({ ...good, [field]: value }), String(value)).toEqual({ ...good, [field]: null });
  });

  it("everyMonths", () => {
    for (const value of [...BAD.filter((v) => v !== 0), 2, 12, 1.5, "0", "6"]) {
      expect(load({ ...good, everyMonths: value }), String(value)).toEqual({ ...good, everyMonths: 3 });
    }
    for (const value of [0, 1, 3, 6]) expect(load({ ...good, everyMonths: value }).everyMonths).toBe(value);
  });

  it("planned, planned.activity och planned.at", () => {
    const none = { ...good, planned: null };
    for (const value of [...BAD, "middag"]) expect(load({ ...good, planned: value }), String(value)).toEqual(none);
    for (const activity of [...BAD, "toString", "__proto__", "Middag", "middag "]) {
      expect(load({ ...good, planned: { ...good.planned, activity } }), String(activity)).toEqual(none);
    }
    const times = [...BAD_DATES, "2027-01-08T24:00", "2027-01-08T18:60", "2027-01-08T18:00:00", "2027-01-08T18:00Z", "2027-01-08 18:00", "2027-02-29T18:00"];
    for (const at of times.filter((t) => t !== "2027-01-08T00:00")) {
      expect(load({ ...good, planned: { ...good.planned, at } }), String(at)).toEqual(none);
    }
  });

  it("okända extra fält följer inte med", () => {
    expect(load({ ...good, names: ["Sara"], planned: { ...good.planned, place: "Storgatan" } })).toEqual(good);
  });

  it("hela exercise av fel typ, och version 1 utan fältet", () => {
    for (const value of BAD) expect(load(value), String(value)).toEqual(defaultState.exercise);
    expect(migrateState({ version: 1 }).exercise).toEqual(defaultState.exercise);
    expect(load(good, 1)).toEqual(good);
  });

  it("trasig exercise kastar inte bort annan data, och samtycke påverkar inte övningen", () => {
    const s = migrateState({ version: 2, inventory: { water: 9 }, exercise: 5, consent: { sensitive: false } });
    expect(s.inventory).toEqual({ water: 9 });
    expect(load(good)).toEqual(good);
  });
});
