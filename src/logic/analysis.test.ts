import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import type { AppState } from "../types";
import { analyzeRules, parseAiAnalysis, questIdForGap, topGaps } from "./analysis";
import { addQuestOnce, customQuestToQuest, questFromGap, questFromProposalInput } from "./customQuests";

function stateWith(patch: Partial<Omit<AppState, "household">> & { household?: Partial<AppState["household"]> }): AppState {
  return { ...defaultState, ...patch, household: { ...defaultState.household, ...patch.household } };
}

/** sv-SE writes thousands with a non-breaking space; the tests use a plain one. */
const plain = (t: string | undefined) => (t ?? "").replace(/[\u00a0\u202f]/g, " ");

const family = stateWith({
  household: { adults: 2, children: 1 },
  inventory: { water: 20, food: 3, cash: 500 },
});

describe("analyzeRules", () => {
  it("räknar vatten per person (barn räknas som en person, som i targets.ts)", () => {
    const water = analyzeRules(family).gaps.find((g) => g.id === "water");
    expect(water).toBeDefined();
    expect(water?.calculation.join("\n")).toContain("3 personer × 3 liter = 9 liter");
    expect(water?.calculation.join("\n")).toContain("9 liter × 7 dygn = 63 liter");
    expect(water?.calculation.join("\n")).toContain("63 − 20 = 43 liter");
    expect(water?.description).toContain("43 liter");
    expect(water?.status).toBe("brist");
  });

  it("räknar kontanter per vuxen och mat i dagar", () => {
    const gaps = analyzeRules(family).gaps;
    const cash = gaps.find((g) => g.id === "cash");
    expect(plain(cash?.calculation.join("\n"))).toContain("2 vuxna × 1 000 kr = 2 000 kr");
    expect(plain(cash?.description)).toContain("1 500 kr saknas");
    const food = gaps.find((g) => g.id === "food");
    expect(food?.description).toContain("4 dagar saknas");
  });

  it("ordnar brister med vatten före mat (MCF) och anger MCF-källa med avsnitt", () => {
    const gaps = analyzeRules(family).gaps;
    const ids = gaps.map((g) => g.id);
    expect(ids.indexOf("water")).toBeLessThan(ids.indexOf("food"));
    expect(gaps.every((g) => g.source === "MCF" && g.sourceSection.length > 0)).toBe(true);
    expect(gaps.find((g) => g.id === "water")?.sourceSection).toBe("Vatten");
    expect(gaps.find((g) => g.id === "cash")?.sourceSection).toBe("Betalningar och kontanter");
  });

  it("ordnar efter prioritet även när bara mat och vatten saknas helt", () => {
    const g = analyzeRules(stateWith({})).gaps;
    expect(g.map((x) => x.id)).toEqual(["water", "food", "cash"]);
    expect(g.every((x) => x.status === "okänt")).toBe(true);
  });

  it("tar bort bristen när målet är nått", () => {
    const ok = stateWith({ household: { adults: 1 }, inventory: { water: 21, food: 7, cash: 1000 } });
    const a = analyzeRules(ok);
    expect(a.gaps).toEqual([]);
    expect(a.summary).toContain("nått");
  });

  it("tar med medicin (30 dagar) och brunn bara när hushållet har det", () => {
    const s = stateWith({
      household: { adults: 1, prescriptionMedicine: true, privateWell: true, housingType: "villa" },
      inventory: { water: 21, food: 7, cash: 1000, medicine: 10 },
    });
    const ids = analyzeRules(s).gaps.map((g) => g.id);
    expect(ids).toEqual(["brunn", "medicine"]);
    expect(analyzeRules(s).gaps[1].description).toContain("20 dagar saknas");
  });

  it("husdjur ger en rad om extra vatten utan påhittad siffra", () => {
    const s = stateWith({ household: { adults: 1, pets: true } });
    const water = analyzeRules(s).gaps.find((g) => g.id === "water");
    expect(water?.calculation.join("\n")).toContain("Husdjur behöver också vatten");
  });

  it("visar när målet har ändrats av användaren", () => {
    const s = stateWith({ household: { adults: 1 }, targetOverrides: { water: { value: 30, source: "user" } }, inventory: { water: 10 } });
    const water = analyzeRules(s).gaps.find((g) => g.id === "water");
    expect(water?.calculation.join("\n")).toContain("ändrat målet till 30 liter");
    expect(water?.description).toContain("20 liter saknas");
  });

  it("topGaps ger högst tre och hoppar över brister vars uppgift är klar", () => {
    expect(topGaps(family, 3).map((g) => g.id)).toEqual(["water", "food", "cash"]);
    const done = { ...family, completedQuestIds: [questIdForGap("water")] };
    expect(topGaps(done, 2).map((g) => g.id)).toEqual(["food", "cash"]);
  });
});

describe("parseAiAnalysis", () => {
  const valid = {
    sammanfattning: "Vatten saknas.",
    berakningar: [{ beskrivning: "Vatten", utrakning: "3 × 3 × 7 = 63 liter" }],
    brister: [
      { id: "vatten-1", rubrik: "Mer vatten", beskrivning: "Det saknas 43 liter.", prioritet: 1, kalla: "MCF", kalla_avsnitt: "Vatten", atgard: "Fyll dunkar." },
      { id: "mat-1", rubrik: "Mer mat", beskrivning: "Det saknas mat.", prioritet: 2, kalla: "MCF", kalla_avsnitt: "Mat", atgard: "Köp konserver." },
    ],
  };

  it("godkänner ett svar med rätt fält", () => {
    const a = parseAiAnalysis(valid);
    expect(a?.origin).toBe("ai");
    expect(a?.gaps.map((g) => g.id)).toEqual(["vatten-1", "mat-1"]);
    expect(a?.gaps[0].targetId).toBe("water");
  });

  it.each([
    ["saknar brister", { sammanfattning: "x", berakningar: [] }],
    ["fel typ på prioritet", { ...valid, brister: [{ ...valid.brister[0], prioritet: "1" }] }],
    ["okänd källa", { ...valid, brister: [{ ...valid.brister[0], kalla: "Wikipedia" }] }],
    ["tom rubrik", { ...valid, brister: [{ ...valid.brister[0], rubrik: " " }] }],
    ["ingen text", null],
  ])("avvisar svar som %s", (_namn, data) => {
    expect(parseAiAnalysis(data)).toBeNull();
  });
});

describe("quests från brist och förslag", () => {
  it("Gör till uppgift: MCF-brist från regler blir en MCF-uppgift med kopplad brist", () => {
    const gap = analyzeRules(family).gaps[0];
    const q = questFromGap(gap, "rules");
    expect(q).toMatchObject({ id: "analys-water", source: "MCF", origin: "rules", linkedGap: "water", targetId: "water", category: "Vatten" });
    const card = customQuestToQuest(q);
    expect(card.sourceType).toBe("mcf");
    expect(card.generated).toEqual({ source: "MCF", origin: "rules", linkedGap: "water" });
  });

  it("samma brist ger samma uppgift (inga dubbletter)", () => {
    const gap = analyzeRules(family).gaps[0];
    const once = addQuestOnce([], questFromGap(gap, "rules"));
    expect(addQuestOnce(once, questFromGap(gap, "rules"))).toHaveLength(1);
  });

  it("skapa_quest från AI blir en AI-uppgift även när underlaget är MCF", () => {
    const q = questFromProposalInput({ titel: "Köp en vevradio", beskrivning: "Så ni når information.", kalla: "MCF", kopplad_brist: "radio" });
    expect(q).toMatchObject({ origin: "ai", source: "MCF", linkedGap: "radio", title: "Köp en vevradio" });
    expect(customQuestToQuest(q!).sourceType).toBe("nara");
  });

  it("ofullständigt förslag ger null och okänd källa blir AI-förslag", () => {
    expect(questFromProposalInput({ titel: "", beskrivning: "x" })).toBeNull();
    expect(questFromProposalInput({ titel: "A", beskrivning: "b", kalla: "Blogg", kopplad_brist: "" })?.source).toBe("AI-förslag");
  });
});
