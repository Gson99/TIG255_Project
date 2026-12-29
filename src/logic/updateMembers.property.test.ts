import { describe, expect, it, vi } from "vitest";
import type { AgeGroup, AppState, GroupMember } from "../types";
import { type HouseholdBase, householdBase, resizeHousehold, updateMembers } from "./profile";
import { type Event, random, AGES, KEYS, keyOf, listed, apply, nextEvent, home, sizeOf, forSequences, anyNamed, smallNamed, unnamed, must } from "./updateMembers.testkit";

// Thousands of sequences: the default 5 s is too short on a busy computer.
vi.setConfig({ testTimeout: 60_000 });

describe.each([
  ["alla namngivna (små hushåll)", smallNamed],
  ["alla namngivna (upp till gränserna)", anyNamed],
  ["ingen namngiven", unnamed],
])("updateMembers, slumpade följder: %s", (_name, start) => {
  it("vuxna 1–10, barn 0–10 och aldrig färre än de listade (upp till 10)", () => {
    forSequences(start, (_before, after, _e, trail) => {
      const { adults, children } = after.household;
      must(Number.isInteger(adults) && adults >= 1 && adults <= 10, () => `vuxna = ${adults}\n${trail()}`);
      must(Number.isInteger(children) && children >= 0 && children <= 10, () => `barn = ${children}\n${trail()}`);
      for (const key of KEYS) must(after.household[key] >= Math.min(10, listed(after, key)), () => `${key} under antalet listade\n${trail()}`);
    });
  });

  it("den som namnges eller flyttar in räknas inte två gånger när det finns onamngivna platser", () => {
    forSequences(start, (before, after, e, trail) => {
      const old = before.profile.members.find((m) => "id" in e && m.id === e.id);
      // A change between child and adult moves an already counted person and is covered below.
      if (old && keyOf(old) !== null) return;
      for (const key of KEYS) {
        if (before.household[key] > listed(before, key)) {
          must(after.household[key] === before.household[key], () => `${key}: ${before.household[key]} -> ${after.household[key]}\n${trail()}`);
        }
      }
    });
  });

  it("byte mellan barn och vuxen lägger aldrig till en person, utom när minst en vuxen krävs", () => {
    forSequences(start, (before, after, e, trail) => {
      if (e.type !== "age") return;
      const old = before.profile.members.find((m) => m.id === e.id)!;
      const now = after.profile.members.find((m) => m.id === e.id)!;
      if (keyOf(old) === null || keyOf(now) === null || keyOf(old) === keyOf(now)) return;
      // More than 10 listed: the count is capped, so the person who moves may not have been counted before.
      if (listed(before, keyOf(old)!) > 10) return;
      const total = (s: AppState) => s.household.adults + s.household.children;
      const neededAdult = keyOf(old) === "adults" && before.household.adults === 1;
      must(total(after) <= total(before) + (neededAdult ? 1 : 0), () => `totalt ${total(before)} -> ${total(after)}\n${trail()}`);
    });
  });

  it("namn, åldersgrupp oförändrad och onamngivna rader ändrar inget antal", () => {
    forSequences(start, (before, after, e, trail) => {
      if (KEYS.every((k) => listed(before, k) === listed(after, k))) {
        must(JSON.stringify(sizeOf(before)) === JSON.stringify(sizeOf(after)), () => `${e.type} ändrade antalet\n${trail()}`);
      }
    });
  });
});

describe("updateMembers: lägg till och ta bort direkt", () => {
  const choices: [string, AgeGroup | undefined, boolean][] = AGES.flatMap((age) => [
    [`${age ?? "ingen ålder"} hemma`, age, true],
    [`${age ?? "ingen ålder"} annanstans`, age, false],
  ]);

  it.each(choices)("återställer antalet efter valfri följd när alla var namngivna från början: %s", (_name, age, atHome) => {
    for (const [ageFirst, start] of [true, false].flatMap((a) => [smallNamed, anyNamed].map((s) => [a, s] as const))) {
      for (let seed = 1; seed <= 500; seed++) {
        const rnd = random(seed);
        let s = start(rnd);
        const steps = Math.floor(rnd() * 30);
        for (let step = 0; step < steps; step++) s = apply(s, nextEvent(s, rnd, `p${step}`));

        const events: Event[] = [
          { type: "age", id: "ny", age },
          { type: "home", id: "ny", atHome },
        ];
        if (!ageFirst) events.reverse();
        const opened = householdBase(s);
        let after = apply(s, { type: "add", id: "ny" }, opened);
        for (const e of events) after = apply(after, e, opened);
        after = apply(after, { type: "remove", id: "ny" }, opened);

        must(
          JSON.stringify(sizeOf(after)) === JSON.stringify(sizeOf(s)),
          () => `seed ${seed}, ålder först ${ageFirst}: ${JSON.stringify(sizeOf(s))} -> ${JSON.stringify(sizeOf(after))}, medlemmar ${JSON.stringify(s.profile.members)}`,
        );
      }
    }
  });
});

describe("updateMembers: rättat felval", () => {
  const person = (id: string, ageGroup?: AgeGroup): GroupMember => ({ id, name: id, places: [], ...(ageGroup ? { ageGroup } : {}) });
  const choose = (s: AppState, id: string, age: AgeGroup, base?: HouseholdBase) => apply(s, { type: "age", id, age }, base);

  it("enda vuxna byts till barn och tillbaka: samma antal som före", () => {
    const start = home(1, 1, [person("jag", "vuxen"), person("barnet", "barn")]);
    const opened = householdBase(start);
    const back = choose(choose(start, "jag", "barn", opened), "jag", "vuxen", opened);
    expect(sizeOf(back)).toEqual({ adults: 1, children: 1 });
  });

  // Arrow keys on a closed select pass "Barn" on the way to "Vuxen" in several browsers.
  it.each([
    ["ensam användare", 1],
    ["två vuxna från intervjun", 2],
  ])("%s: Barn och sedan Vuxen ger samma antal som Vuxen direkt", (_name, adults) => {
    const added = apply(home(adults, 0), { type: "add", id: "p" });
    const opened = householdBase(home(adults, 0));
    const direct = choose(added, "p", "vuxen", opened);
    const corrected = choose(choose(added, "p", "barn", opened), "p", "vuxen", opened);
    expect(sizeOf(corrected)).toEqual(sizeOf(direct));
  });
});

describe("updateMembers: en redigering räknas från hur det var när den började", () => {
  it.each([
    ["alla namngivna", smallNamed],
    ["ingen namngiven", unnamed],
  ])("resultatet beror bara på början och slutläget (%s)", (_name, start) => {
    for (let seed = 1; seed <= 1000; seed++) {
      const rnd = random(seed);
      const first = start(rnd);
      const opened = householdBase(first);
      let s = first;
      for (let step = 0; step < 40; step++) {
        s = apply(s, nextEvent(s, rnd, `p${step}`), opened);
        const direct = resizeHousehold(opened, s.profile.members);
        must(JSON.stringify(sizeOf(s)) === JSON.stringify(direct), () => `seed ${seed}, steg ${step}`);
      }
      // Back to the members at the start gives the size at the start.
      const restored = updateMembers(s, opened.members, opened);
      must(JSON.stringify(sizeOf(restored)) === JSON.stringify(sizeOf(first)), () => `seed ${seed}: ${JSON.stringify(sizeOf(restored))}`);
    }
  });
});
