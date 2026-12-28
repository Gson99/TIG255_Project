import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import { answerTipQuestion, dismissTip, parseAiTips, questFromTip, restoreTips, ruleTips, tipAction, tipsFor } from "./aiTips";

const answer = {
  tips: [
    { kategori: "skydd", titel: "Närmaste skyddsrum", text: "Gå till skyddsrummet på Storgatan.", varfor: "Det ligger nära hemmet.", kalla: "MCF", kalla_avsnitt: "Skyddsrum", sparas_i: "" },
    { kategori: "kop", titel: "Vattendunkar", text: "Skaffa dunkar för 3 liter per person och dygn.", varfor: "Ni har inga.", kalla: "MCF", kalla_avsnitt: "Vatten", sparas_i: "" },
    { kategori: "fraga", titel: "Ficklampor?", text: "Har ni ficklampor hemma?", varfor: "Det saknas i profilen.", kalla: "AI-förslag", kalla_avsnitt: "", sparas_i: "resurser" },
    { kategori: "okänd", titel: "x", text: "y" },
    { kategori: "plan", titel: "", text: "utan rubrik" },
  ],
};

describe("AI-tips", () => {
  it("läser AI:ns svar och hoppar över ogiltiga tips", () => {
    const tips = parseAiTips(answer)!;
    expect(tips.map((t) => t.kind)).toEqual(["skydd", "kop", "fraga"]);
    expect(tips[2].saveTo).toBe("resurser");
    expect(tips[0].saveTo).toBeNull();
    expect(parseAiTips({ inget: [] })).toBeNull();
    // Samma rubrik ger samma id, så att ett avfärdat tips förblir avfärdat.
    expect(parseAiTips(answer)![0].id).toBe(tips[0].id);
  });

  it("delar upp tipsen mellan kartan och beredskapen och döljer avfärdade", () => {
    const tips = parseAiTips(answer)!;
    expect(tipsFor(tips, "karta", []).map((t) => t.kind)).toEqual(["skydd"]);
    expect(tipsFor(tips, "beredskap", [tips[1].id]).map((t) => t.kind)).toEqual(["fraga"]);
  });

  it("svar på en fråga sparas i profilen och frågan försvinner", () => {
    const q = parseAiTips(answer)![2];
    const s = answerTipQuestion(defaultState, q, "  Ja, två stycken ");
    expect(s.profile.resources).toContain("Har ni ficklampor hemma? Ja, två stycken");
    expect(s.dismissedTips).toContain(q.id);
    expect(answerTipQuestion(defaultState, q, "   ")).toBe(defaultState);
  });

  it("ett tips kan bli en uppgift markerad som AI-förslag, och avfärdade tips kan visas igen", () => {
    const [skydd] = parseAiTips(answer)!;
    const quest = questFromTip(skydd);
    expect(quest.origin).toBe("ai");
    expect(quest.mapPlace).toBe("shelter");
    const dismissed = dismissTip(defaultState, skydd.id);
    expect(dismissTip(dismissed, skydd.id)).toBe(dismissed);
    expect(restoreTips(dismissed).dismissedTips).toEqual([]);
  });
});

describe("tipAction (user feedback 2026-12-28: act right in the tip)", () => {
  const base = { id: "x", title: "", text: "", why: "", source: "MCF" as const, section: "", saveTo: null };
  it("lets you fill in a supply in the tip", () => {
    expect(tipAction({ ...base, kind: "kop", targetId: "water" })).toEqual({ kind: "inventory", targetId: "water" });
    expect(tipAction({ ...base, kind: "kop", title: "Skaffa kontanter" })).toEqual({ kind: "inventory", targetId: "cash" });
    expect(tipAction({ ...base, kind: "kop", title: "Köp en vevradio" })).toMatchObject({ kind: "go", sub: "hushall" });
  });
  it("sends plan and meeting tips to the plan, and missing places to the profile", () => {
    expect(tipAction({ ...base, kind: "plan" })).toMatchObject({ kind: "go", sub: "plan" });
    expect(tipAction({ ...base, kind: "ta-sig" })).toMatchObject({ kind: "go", sub: "plan" });
    expect(tipAction({ ...base, kind: "skydd", id: "regel-skydd" })).toMatchObject({ kind: "go", sub: "oversikt" });
    expect(tipAction({ ...base, kind: "fraga" })).toBeNull();
  });
  it("gives the app's own supply tips a target", () => {
    const tips = ruleTips(defaultState).filter((t) => t.kind === "kop");
    expect(tips.length).toBeGreaterThan(0);
    expect(tips.every((t) => t.targetId)).toBe(true);
  });
});
