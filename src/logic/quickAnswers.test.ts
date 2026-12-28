import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import type { AppState } from "../types";
import { ruleTips, tipsFor, questFromTip } from "./aiTips";
import { topGaps } from "./analysis";
import { briefing, hasOwnData, matchQuestion, quickAnswer, shoppingList, suggestedQuestions } from "./quickAnswers";
import { getQuestions, isApplicable, readFreeTextAnswer } from "./interview";
import { summarizeVemKanVad } from "./vemKanVad";
import { applyProfileChanges } from "./profile";
import { toBlocks } from "../components/ui/LabelledText";

const family: AppState = {
  ...defaultState,
  household: { ...defaultState.household, adults: 2, children: 2, housingType: "lägenhet", housingKnown: true },
  inventory: { water: 10, food: 3, cash: 500 },
};

describe("regler först: svar utan AI", () => {
  it("analysens rubriker har korrekt svenska (inte 'Ert mat')", () => {
    const titles = topGaps(family, 10).map((g) => g.title);
    expect(titles).toContain("För lite mat");
    expect(titles).toContain("För lite kontanter");
    expect(titles.join(" ")).not.toMatch(/\bErt (mat|kontanter|medicin)\b|Räkna ert/);
  });

  it("inköpslistan räknar om bristen till konkreta saker", () => {
    const list = shoppingList(family);
    const water = list.find((i) => i.id === "vatten")!;
    // 4 personer × 3 liter × 7 dygn = 84 liter, 10 finns: 74 liter = 8 dunkar à 10 liter.
    expect(water.text).toContain("74 liter");
    expect(water.text).toContain("8 dunkar");
    expect(list.some((i) => i.id === "barn")).toBe(true);
    expect(list.some((i) => i.id === "husdjur")).toBe(false);
  });

  it("utrustning som redan finns hamnar inte på listan", () => {
    const s = { ...family, profile: { ...family.profile, resources: "Radio på vev, ficklampa" } };
    const ids = shoppingList(s).map((i) => i.id);
    expect(ids).not.toContain("radio");
    expect(ids).not.toContain("ficklampa");
  });

  it("medicin kommer aldrig med utan samtycke", () => {
    const s = { ...family, household: { ...family.household, prescriptionMedicine: true }, consent: { ...family.consent, sensitive: false } };
    expect(shoppingList(s).some((i) => i.id === "medicin")).toBe(false);
  });

  it("genomgången utan data ger MCF:s grundråd, med data de tre viktigaste bristerna", () => {
    expect(hasOwnData(defaultState)).toBe(false);
    expect(briefing(defaultState).text).toContain("Vatten");
    const b = briefing(family);
    expect(b.text).toContain("er 4");
    expect(b.text).toContain("Viktigast just nu");
    expect(b.sources.length).toBeGreaterThan(0);
  });

  it("varje förslagsfråga har ett fast svar med källa", () => {
    for (const q of suggestedQuestions(family)) {
      const a = quickAnswer(q.id, family);
      expect(a, q.id).not.toBeNull();
      expect(a!.text.length).toBeGreaterThan(20);
    }
    expect(quickAnswer("hesa", family)!.text).toContain("Faran över");
    expect(quickAnswer("hesa", family)!.sources[0].label).toContain("Hesa Fredrik");
    expect(quickAnswer("okänd", family)).toBeNull();
  });

  it("regeltipsen visas direkt, är märkta som appens egna och kan bli uppgifter", () => {
    const tips = ruleTips(family);
    expect(tipsFor(tips, "beredskap", []).length).toBeGreaterThan(0);
    expect(tipsFor(tips, "karta", []).map((t) => t.kind)).toEqual(["skydd", "ta-sig"]);
    expect(tips.every((t) => t.origin === "rules")).toBe(true);
    expect(questFromTip(tips[0]).origin).toBe("rules");
    expect(tips.find((t) => t.kind === "ta-sig")!.text).toContain("hämtar barnen");
  });
});

describe("andra rundan efter persona-testet (Lars och Fatima)", () => {
  it("fria frågor om kända ämnen får appens svar direkt", () => {
    expect(matchQuestion("Vad betyder signalen från Hesa Fredrik?")).toBe("hesa");
    expect(matchQuestion("Vad ska vi handla?")).toBe("inkop");
    expect(matchQuestion("Hur får jag pensionärerna i föreningen med?")).toBe("kvarter");
    expect(matchQuestion("Hur får korna vatten?")).toBeNull();
  });

  it("inköpslistan använder det som står under utrustning (elverk, vedkamin, kor)", () => {
    const farm = { ...family, household: { ...family.household, housingType: "villa" as const }, profile: { ...family.profile, resources: "Dieselelverk, vedkamin, 40 kor" } };
    const ids = shoppingList(farm).map((i) => i.id);
    expect(ids).toContain("bransle");
    expect(ids).toContain("djur");
    expect(ids).not.toContain("filtar");
    expect(ids).not.toContain("stormkok");
    expect(shoppingList(family).map((i) => i.id)).not.toContain("djur");
  });

  it("intervjun frågar inte om våningsplan i en villa", () => {
    const villa = { ...defaultState, household: { ...defaultState.household, housingType: "villa" as const, housingKnown: true } };
    expect(getQuestions(villa).filter((q) => isApplicable(q, villa)).map((q) => q.id)).not.toContain("vaning");
    expect(getQuestions(family).filter((q) => isApplicable(q, family)).map((q) => q.id)).toContain("vaning");
  });

  it("den som behöver extra stöd får ingen uppgift, utan en daglig koll", () => {
    const members = [
      { id: "g", name: "Göran", ageGroup: "äldre" as const, places: [], skills: ["vatten-avlopp"], things: [], share: "ja" as const },
      { id: "l", name: "Lina", ageGroup: "vuxen" as const, places: [], skills: ["forsta-hjalpen"], things: [], share: "ja" as const },
    ];
    const s = { ...defaultState, profile: { ...defaultState.profile, members } } as AppState;
    const summary = summarizeVemKanVad(s);
    const goranTasks = summary.schedule.filter((r) => !r.checkOn && (r.assignee === "Göran" || r.reserve === "Göran"));
    expect(goranTasks).toEqual([]);
    expect(summary.dailyCheck.needers).toContain("Göran");
  });
});

describe("omtest Ahmed: fritext i intervjun går inte förlorad utan AI", () => {
  it("läser vuxna, barn och bostad ur en mening", () => {
    const r = readFreeTextAnswer(defaultState, "Jag och min fru, två barn 3 och 7 år. Lägenhet 4 våning i Angered.");
    expect(r.state.household).toMatchObject({ adults: 2, children: 2, housingType: "lägenhet", housingKnown: true });
    expect(r.state.profile.answered).toEqual(expect.arrayContaining(["vuxna", "barn", "bostad"]));
    expect(r.understood).toHaveLength(3);
  });

  it("ensamboende och text som inte förstås", () => {
    expect(readFreeTextAnswer(defaultState, "jag bor ensam i ett hus på landet").state.household.adults).toBe(1);
    const none = readFreeTextAnswer(defaultState, "vet inte");
    expect(none.understood).toEqual([]);
    expect(none.state).toBe(defaultState);
  });

  it("förstår Lars och Margaretas svar: villa, brunn, husdjur och vatten", () => {
    const lars = readFreeTextAnswer(defaultState, "villa på landet, egen brunn med elpump");
    expect(lars.state.household).toMatchObject({ housingType: "villa", privateWell: true });
    const s2 = readFreeTextAnswer(lars.state, "fru och jag, hund och tre katter").state;
    expect(s2.household).toMatchObject({ adults: 2, pets: true });
    expect(readFreeTextAnswer(defaultState, "nej inga djur").state.household.pets).toBe(false);
    expect(readFreeTextAnswer(defaultState, "jag har lite vatten på flaska kanske 4 liter").state.inventory.water).toBe(4);
    // A number of litres that is not about water is not read as water.
    expect(readFreeTextAnswer(defaultState, "en tank på 200 liter diesel").understood).toEqual([]);
  });

  it("förstår räkneord, kontanter, källare och 'frun' (persona-test 2026-12-22)", () => {
    expect(readFreeTextAnswer(defaultState, "jag har ungefär fyra liter vatten").state.inventory.water).toBe(4);
    expect(readFreeTextAnswer(defaultState, "Jag och frun, båda runt 58").state.household.adults).toBe(2);
    expect(readFreeTextAnswer(defaultState, "vi har 2 000 kr i kontanter hemma").state.inventory.cash).toBe(2000);
    const villa = readFreeTextAnswer(defaultState, "villa").state;
    expect(readFreeTextAnswer(villa, "ja vi har en källare").state.profile.basement).toBe(true);
    expect(readFreeTextAnswer(villa, "nej, ingen källare").state.profile.basement).toBe(false);
  });

  it("AI:ns profiländringar tål andra fältnamn", () => {
    const r = applyProfileChanges(defaultState, { hushall: { vuxna: "2" }, husdjur: "hund och tre katter", resurser: { utrustning: ["elverk", "vedkamin"] } });
    expect(r.state.household.adults).toBe(2);
    expect(r.state.household.pets).toBe(true);
    expect(r.state.profile.resources).toBe("elverk, vedkamin");
    const more = applyProfileChanges(r.state, { resurser: { utrustning: "diesel för två dygn" } });
    expect(more.state.profile.resources).toBe("elverk, vedkamin, diesel för två dygn");
    expect(applyProfileChanges(defaultState, { antal_vuxna: 3 }).state.household.adults).toBe(3);
  });
});

describe("AI-svarens markdown", () => {
  it("delar upp i stycken, listor och rubriker", () => {
    const blocks = toBlocks("## Rubrik\nFörsta raden\nandra raden\n\n- a\n- **b**\n\n1. ett\n\n2. två");
    expect(blocks.map((b) => b.kind)).toEqual(["h", "p", "ul", "ol"]);
    expect(blocks[2]).toMatchObject({ items: ["a", "**b**"] });
    expect(blocks[3]).toMatchObject({ items: ["ett", "två"] });
  });
});

describe("persona test Ahmed 2026-12-22", () => {
  it("does not add the same member twice when the AI adds a note in brackets", () => {
    const first = applyProfileChanges(defaultState, { medlemmar: [{ namn: "Vuxen 2", alder: "vuxen" }] }).state;
    const second = applyProfileChanges(first, { medlemmar: [{ namn: "Vuxen 2 (fru)", alder: "vuxen" }] }).state;
    expect(second.profile.members.filter((m) => m.name.startsWith("Vuxen 2"))).toHaveLength(1);
  });

  it("saves food days from a range and from weeks", () => {
    const r = readFreeTextAnswer(defaultState, "10 liter vatten och mat för 2–3 dagar");
    expect(r.understood).toContain("mat för 2 dagar");
    expect(readFreeTextAnswer(defaultState, "vi har mat för en vecka").understood).toContain("mat för 7 dagar");
  });
});

describe("persona test Fatima 2026-12-22: Vem kan vad from the AI", () => {
  it("saves what a member can and has, mapped to the app's choices", () => {
    const r = applyProfileChanges(defaultState, { medlemmar: [{ namn: "Johan", alder: "50", kan: ["första hjälpen"], har: "filtar och generator" }] });
    const johan = r.state.profile.members.find((m) => m.name === "Johan")!;
    expect(johan.skills).toEqual(["forsta-hjalpen"]);
    expect(johan.things).toEqual(["filtar", "elverk"]);
    expect(johan.share).toBeUndefined();
    expect(r.applied).toContain("Johan kan: Första hjälpen");
    expect(r.applied).toContain("Johan har: filtar, Elverk");
  });

  it("adds to an existing member without repeating skills", () => {
    const first = applyProfileChanges(defaultState, { medlemmar: [{ namn: "Johan", kan: "körkort" }] }).state;
    const r = applyProfileChanges(first, { medlemmar: [{ namn: "Johan", kan: ["körkort", "sjuksköterska"] }] });
    expect(r.state.profile.members.find((m) => m.name === "Johan")!.skills).toEqual(["korkort", "forsta-hjalpen"]);
    expect(r.applied).toEqual(["Johan kan: Första hjälpen"]);
  });
});
