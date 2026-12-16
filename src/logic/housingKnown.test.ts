import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import { migrateState } from "../state/migrate";
import { buildContext } from "./aiContext";
import { answerQuestion } from "./interview";
import { applyProfileChanges, toAiProfile } from "./profile";

describe("bostadstyp som inte är vald", () => {
  it("skickas som okänd till AI:n, inte som lägenhet", () => {
    expect(buildContext(defaultState, [])).toContain("bostadstyp okänd");
    expect(toAiProfile(defaultState)).toMatchObject({ bostad: { typ: "okänd" } });
  });

  it("blir känd när intervjun besvaras", () => {
    const s = answerQuestion(defaultState, "bostad", "villa");
    expect(s.household).toMatchObject({ housingType: "villa", housingKnown: true });
    expect(buildContext(s, [])).toContain("villa");
  });

  it("blir känd när AI:n föreslår samma typ som standardvärdet och förslaget sparas", () => {
    const r = applyProfileChanges(defaultState, { bostad: { typ: "lägenhet" } });
    expect(r.state.household.housingKnown).toBe(true);
    expect(r.applied).toContain("Bostad: lägenhet");
  });

  it("räknas som känd i gammal sparad data utom när det var standardvärdet lägenhet", () => {
    const old = (housingType: string, answered: string[] = []) =>
      migrateState({ ...defaultState, household: { adults: 1, children: 0, housingType }, profile: { ...defaultState.profile, answered } });
    expect(old("villa").household.housingKnown).toBe(true);
    expect(old("lägenhet").household.housingKnown).toBe(false);
    expect(old("lägenhet", ["bostad"]).household.housingKnown).toBe(true);
    expect(migrateState({ ...defaultState, household: { ...defaultState.household, housingKnown: true } }).household.housingKnown).toBe(true);
  });
});
