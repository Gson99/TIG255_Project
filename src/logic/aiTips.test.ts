import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import { answerTipQuestion, dismissTip, parseAiTips, questFromTip, restoreTips, tipsFor } from "./aiTips";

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
