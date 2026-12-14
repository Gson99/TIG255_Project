import { describe, expect, it } from "vitest";
import { buildSystem, stableStringify } from "./prompt";
import { SKILL_NAMES } from "./skills";
import { TOOL_DEFINITIONS } from "./tools";

describe("buildSystem", () => {
  it("ger byte-identiskt block 1 för olika skills och profiler", () => {
    const a = buildSystem({ skill: null, profile: null });
    const b = buildSystem({ skill: "krisovning", profile: { namn: "Anna", antal: 3 } });
    const c = buildSystem({ skill: "gruppplan", profile: { z: 1, a: [{ y: 1, x: 2 }] } });
    expect(a[0].text).toBe(b[0].text);
    expect(b[0].text).toBe(c[0].text);
    for (const skill of SKILL_NAMES) {
      expect(buildSystem({ skill, profile: {} })[0].text).toBe(a[0].text);
    }
  });

  it("sätter cache_control bara på block 1", () => {
    const system = buildSystem({ skill: "gruppplan", profile: null });
    expect(system).toHaveLength(2);
    expect(system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(system[1].cache_control).toBeUndefined();
  });

  it("har bas-systemprompt och kunskapsbas i block 1, utan egna kopplingar", () => {
    const block1 = buildSystem({ skill: null, profile: null })[0].text;
    expect(block1.startsWith("Du är AI-guiden i Nära")).toBe(true);
    expect(block1).toContain("[MCF | Vatten | källtext");
    expect(block1).toContain("[Ready Together |");
    expect(block1).not.toMatch(/För vårt projekt|EGNA KOPPLINGAR|hittade jag INTE/);
    // Bas-prompten nämner namnen som exempel på vad som inte ska användas, så bara kunskapsdelen kontrolleras.
    expect(block1.split("# Kunskapsbas")[1]).not.toMatch(/Priority Services Register|Local Resilience Forum|en en /);
    expect(block1).not.toMatch(/\b20\d\d-\d\d-\d\dT/); // inga tidsstämplar
  });

  it("lägger skill och profil i block 2 med sorterade nycklar", () => {
    const block2 = buildSystem({ skill: "krisovning", profile: { b: 1, a: 2 } })[1].text;
    expect(block2).toContain("# Skill: krisovning");
    expect(block2.indexOf('"a"')).toBeLessThan(block2.indexOf('"b"'));
    expect(buildSystem({ skill: null, profile: null })[1].text).toContain("Ingen profil har skapats än.");
  });

  it("stableStringify är oberoende av nyckelordning", () => {
    expect(stableStringify({ b: 1, a: { d: 1, c: 2 } })).toBe(stableStringify({ a: { c: 2, d: 1 }, b: 1 }));
  });

  it("har verktygslistan i fast ordning", () => {
    expect(TOOL_DEFINITIONS.map((t) => t.name)).toEqual([
      "sok_kunskap",
      "hamta_profil",
      "uppdatera_profil",
      "hamta_karta",
      "skapa_quest",
      "hamta_plan",
      "uppdatera_plan",
    ]);
  });
});
