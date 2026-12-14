import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import { countShared, looksLikeAddress, withdrawAllShared } from "./community";

describe("hjälp i närområdet (frivillighet och integritet)", () => {
  const shared = {
    ...defaultState,
    sharedCompetencyIds: ["el"],
    sharedResources: [{ id: "r1", name: "Gasolkök", type: "matlagning" as const, locationId: "loc-garden" }],
    completedQuestIds: ["x"],
  };
  it("delar ingenting från början", () => {
    expect(countShared(defaultState)).toBe(0);
  });
  it("dra tillbaka allt tömmer bara det som delas", () => {
    expect(countShared(shared)).toBe(2);
    const after = withdrawAllShared(shared);
    expect(countShared(after)).toBe(0);
    expect(after.completedQuestIds).toEqual(["x"]);
  });
  it("varnar för adresser och telefonnummer men inte för vanliga resurser", () => {
    expect(looksLikeAddress("Storgatan 12")).toBe(true);
    expect(looksLikeAddress("ring 070-1234567")).toBe(true);
    expect(looksLikeAddress("ring 070-123 45 67")).toBe(true);
    expect(looksLikeAddress("08-123 456 78")).toBe(true);
    expect(looksLikeAddress("Drottninggatan12")).toBe(true);
    expect(looksLikeAddress("Gasolkök")).toBe(false);
    expect(looksLikeAddress("Gasolkök 2 st, 10 liter")).toBe(false);
    expect(looksLikeAddress("Vattendunkar (4 st)")).toBe(false);
  });
});
