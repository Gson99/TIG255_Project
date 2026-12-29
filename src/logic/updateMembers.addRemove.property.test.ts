import { describe, expect, it } from "vitest";
import { AGES, KEYS, listed, apply, sizeOf, forSequences, anyNamed, must } from "./updateMembers.testkit";

describe("updateMembers: lägg till och ta bort när alla är namngivna i stunden", () => {
  it("återställer alltid antalet", () => {
    let checked = 0;
    forSequences(anyNamed, (_before, s, _e, trail) => {
      if (KEYS.some((k) => s.household[k] !== listed(s, k))) return;
      for (const age of AGES) {
        const after = apply(apply(apply(s, { type: "add", id: "ny" }), { type: "age", id: "ny", age }), { type: "remove", id: "ny" });
        must(JSON.stringify(sizeOf(after)) === JSON.stringify(sizeOf(s)), () => `${age}: ${JSON.stringify(sizeOf(after))}\n${trail()}`);
        checked++;
      }
    });
    expect(checked).toBeGreaterThan(1000);
  }, 120_000);
});
