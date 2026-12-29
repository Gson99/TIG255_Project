import { expect } from "vitest";
import { defaultState } from "../state/defaultState";
import type { AgeGroup, AppState, GroupMember } from "../types";
import { type HouseholdBase, updateMembers } from "./profile";

// Shared by the property tests of updateMembers (two files, so that vitest runs them side by side): many random sequences of the things that can be done to the members in ProfileEditor.
// Seeded, so a failure can be reproduced from the seed and the logged events.

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const AGES: (AgeGroup | undefined)[] = ["barn", "vuxen", "äldre", undefined];
type Key = "adults" | "children";
export const KEYS: Key[] = ["adults", "children"];

export function keyOf(m: GroupMember): Key | null {
  if (m.livesElsewhere || !m.ageGroup) return null;
  return m.ageGroup === "barn" ? "children" : "adults";
}

export const listed = (s: AppState, key: Key) => s.profile.members.filter((m) => keyOf(m) === key).length;

export type Event =
  | { type: "add"; id: string }
  | { type: "age"; id: string; age: AgeGroup | undefined }
  | { type: "home"; id: string; atHome: boolean }
  | { type: "remove"; id: string };

/** `base` = the household when the editor was opened. Left out: every event is a session of its own. */
export function apply(s: AppState, e: Event, base?: HouseholdBase): AppState {
  const members = s.profile.members;
  if (e.type === "add") return updateMembers(s, [...members, { id: e.id, name: "", places: [] }], base);
  if (e.type === "remove") return updateMembers(s, members.filter((m) => m.id !== e.id), base);
  return updateMembers(
    s,
    members.map((m) => {
      if (m.id !== e.id) return m;
      const copy = { ...m };
      if (e.type === "age") {
        if (e.age) copy.ageGroup = e.age;
        else delete copy.ageGroup;
      } else if (e.atHome) delete copy.livesElsewhere;
      else copy.livesElsewhere = true;
      return copy;
    }),
    base,
  );
}

export function nextEvent(s: AppState, rnd: () => number, id: string): Event {
  const members = s.profile.members;
  const pick = rnd();
  if (members.length === 0 || pick < 0.3) return { type: "add", id };
  const target = members[Math.floor(rnd() * members.length)].id;
  if (pick < 0.65) return { type: "age", id: target, age: AGES[Math.floor(rnd() * AGES.length)] };
  if (pick < 0.8) return { type: "home", id: target, atHome: rnd() < 0.5 };
  return { type: "remove", id: target };
}

export function home(adults: number, children: number, members: GroupMember[] = []): AppState {
  return { ...defaultState, household: { ...defaultState.household, adults, children }, profile: { ...defaultState.profile, members } };
}

/** A household where everyone counted is also named. */
export function allNamed(adults: number, children: number): AppState {
  const person = (id: string, ageGroup: AgeGroup): GroupMember => ({ id, name: id, places: [], ageGroup });
  return home(adults, children, [
    ...Array.from({ length: adults }, (_, i) => person(`v${i}`, "vuxen")),
    ...Array.from({ length: children }, (_, i) => person(`b${i}`, "barn")),
  ]);
}

export const sizeOf = (s: AppState) => ({ adults: s.household.adults, children: s.household.children });

/** Runs `check` after every step of many sequences. `start` may hold unnamed people. */
export function forSequences(start: (rnd: () => number) => AppState, check: (before: AppState, after: AppState, e: Event, trail: () => string) => void) {
  for (let seed = 1; seed <= 2000; seed++) {
    const rnd = random(seed);
    let s = start(rnd);
    const first = s;
    const events: Event[] = [];
    // Built only when something fails: writing it at every step took most of the time.
    const trail = () =>
      [`seed ${seed}, start ${JSON.stringify(sizeOf(first))} med ${first.profile.members.length} namngivna`, ...events.map((e) => JSON.stringify(e))].join("\n");
    for (let step = 0; step < 60; step++) {
      const e = nextEvent(s, rnd, `p${step}`);
      const after = apply(s, e);
      events.push(e);
      check(s, after, e, trail);
      s = after;
    }
  }
}

export const anyNamed = (rnd: () => number) => allNamed(1 + Math.floor(rnd() * 10), Math.floor(rnd() * 11));
export const smallNamed = (rnd: () => number) => allNamed(1 + Math.floor(rnd() * 3), Math.floor(rnd() * 3));
export const unnamed = (rnd: () => number) => home(1 + Math.floor(rnd() * 10), Math.floor(rnd() * 11));

// expect() only on failure, or a million assertions make the run slow.
export const must = (ok: boolean, message: () => string) => {
  if (!ok) expect.fail(message());
};
