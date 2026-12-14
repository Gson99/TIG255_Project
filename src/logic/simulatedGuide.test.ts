import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import { simulatedAnswer } from "./simulatedGuide";

describe("simulerad guide: nyckelord matchas som ordbörjan", () => {
  it("ett nyckelord inuti ett annat ord ger ingen träff ('klar' i 'förklara')", () => {
    const a = simulatedAnswer(defaultState, "Kan du förklara?");
    expect(a.sources).toEqual([]);
    expect(a.text).toMatch(/tyvärr/);
  });
  it("ordbörjan matchar fortfarande ('prioritera', 'skyddsrum')", () => {
    expect(simulatedAnswer(defaultState, "Var ligger närmaste skyddsrum?").sources[0].id).toBe("mcf-skyddsrum");
    expect(simulatedAnswer(defaultState, "Vad betyder Hesa Fredrik-signalerna?").sources[0].id).toBe("mcf-hesa-fredrik");
    expect(simulatedAnswer(defaultState, "Vad borde jag prioritera härnäst?").text.length).toBeGreaterThan(0);
  });
});
