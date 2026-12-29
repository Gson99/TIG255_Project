import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import { PLAN_TEMPLATE, PLAN_TEMPLATE_NO_KIDS } from "../state/defaultState";
import type { AppState } from "../types";
import { planGaps } from "./plan";
import { toAiProfile } from "./profile";
import { isPlanTemplate, isSolo, livesAlone, planTemplateFor } from "./solo";

const alone: AppState = { ...defaultState, household: { ...defaultState.household, adults: 1, children: 0 }, profile: { ...defaultState.profile, members: [] } };
const family: AppState = { ...alone, household: { ...alone.household, adults: 2, children: 1 } };

describe("ensamläge (persona test Sara 2026-12-22)", () => {
  it("knows who lives alone", () => {
    expect(isSolo(alone)).toBe(true);
    expect(isSolo(family)).toBe(false);
  });

  it("drops the gaps about dividing tasks for someone alone", () => {
    const ids = (solo: boolean) => planGaps(alone.plan, [], { solo }).map((g) => g.id);
    expect(ids(false)).toContain("responsible");
    expect(ids(true)).not.toContain("responsible");
  });

  it("uses a template without children when there are none", () => {
    expect(planTemplateFor(alone)).toBe(PLAN_TEMPLATE_NO_KIDS);
    expect(planTemplateFor(family)).toBe(PLAN_TEMPLATE);
    expect(PLAN_TEMPLATE_NO_KIDS).not.toContain("barnen");
    expect(isPlanTemplate(PLAN_TEMPLATE_NO_KIDS)).toBe(true);
  });

  it("tells the AI that the user lives alone", () => {
    expect(toAiProfile(alone)).toMatchObject({ bor_ensam: true });
    expect(toAiProfile(family)).toMatchObject({ bor_ensam: false });
  });
});

describe("bor ensam men har en grupp", () => {
  const morfar = { id: "m", name: "morfar", places: [], livesElsewhere: true as const };
  const withMorfar: AppState = { ...alone, profile: { ...alone.profile, members: [morfar] } };

  it("bor ensam, men är inte ensam i gruppen", () => {
    expect(livesAlone(withMorfar)).toBe(true);
    expect(isSolo(withMorfar)).toBe(false);
    expect(toAiProfile(withMorfar)).toMatchObject({ bor_ensam: false });
  });

  it("en själv i listan räknas inte som sällskap", () => {
    const me = { id: "j", name: "jag", places: [] };
    const state: AppState = { ...alone, profile: { ...alone.profile, members: [me, morfar] } };
    expect(livesAlone(state)).toBe(true);
    expect(livesAlone({ ...alone, profile: { ...alone.profile, members: [me, { ...me, id: "k" }] } })).toBe(false);
  });
});
