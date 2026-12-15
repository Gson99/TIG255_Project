import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import { AiError, type AiAdapter } from "./ai/types";
import {
  claimsSafe,
  HOME_DISCLAIMER,
  homeActionQuestId,
  parseAiHome,
  questFromHomeAction,
  type HomeForm,
} from "./homeGuidance";
import { NO_AI_HOME, runHomeAnalysis } from "./homeRunner";

const form: HomeForm = { housing: "lägenhet", floors: "3", windows: "5 fönster mot söder", basement: "ja" };

describe("claimsSafe", () => {
  it("fångar påståenden men inte negationer", () => {
    expect(claimsSafe("Källaren är säkert.")).toBe(true);
    expect(claimsSafe("Det är inte säkert att rummet skyddar.")).toBe(false);
    expect(claimsSafe("Ingen garanti.")).toBe(false);
  });
  it("fångar säker, säkra och säkraste, men tillåter negation och uppmaningen Säkra", () => {
    expect(claimsSafe("Hallen är säker.")).toBe(true);
    expect(claimsSafe("Rummen är helt säkra.")).toBe(true);
    expect(claimsSafe("Hallen är det säkraste rummet.")).toBe(true);
    expect(claimsSafe("Rummet är säkert, men inte fönstret.")).toBe(true);
    expect(claimsSafe("Jag kan inte garantera att rummet är säkert.")).toBe(false);
    expect(claimsSafe("Rummen är inte säkra.")).toBe(false);
    expect(claimsSafe("Säkra lösa föremål vid fönstret.")).toBe(false);
  });
});

const good = {
  sammanfattning: "Lägenheten kan ha ett rum utan fönster.",
  mojliga_risker: ["Många fönster mot söder."],
  mojliga_rum_med_battre_skydd: [{ rum: "Hallen", motivering: "Inomhus och utan fönster (MCF)." }],
  atgarder: [{ atgard: "Sätt upp en brandvarnare per våning.", kalla: "MCF" }],
  vad_bilden_inte_visar: ["Byggnadens konstruktion."],
  forbehall: "Något annat än appens egen text.",
};

describe("parseAiHome", () => {
  it("läser ett giltigt svar och använder appens egen förbehållstext", () => {
    const a = parseAiHome(good);
    expect(a?.origin).toBe("ai");
    expect(a?.rooms).toEqual([{ room: "Hallen", reason: "Inomhus och utan fönster (MCF)." }]);
    expect(a?.actions[0]).toEqual({ action: "Sätt upp en brandvarnare per våning.", source: "MCF" });
    expect(a?.disclaimer).toBe(HOME_DISCLAIMER);
  });
  it("avvisar fel form, okänd källa och tomma åtgärder", () => {
    expect(parseAiHome(null)).toBeNull();
    expect(parseAiHome({ ...good, mojliga_risker: "text" })).toBeNull();
    expect(parseAiHome({ ...good, atgarder: [{ atgard: "x", kalla: "Wikipedia" }] })).toBeNull();
    expect(parseAiHome({ ...good, atgarder: [{ atgard: " ", kalla: "MCF" }] })).toBeNull();
    expect(parseAiHome({ ...good, mojliga_rum_med_battre_skydd: [{ rum: "Hall" }] })).toBeNull();
  });
  it("avvisar svar som påstår att något är säkert", () => {
    expect(parseAiHome({ ...good, sammanfattning: "Källaren är säkert." })).toBeNull();
    expect(parseAiHome({ ...good, mojliga_rum_med_battre_skydd: [{ rum: "Hallen", motivering: "Det är säkert här." }] })).toBeNull();
    expect(parseAiHome({ ...good, vad_bilden_inte_visar: ["Bilden visar att huset är säkert."] })).toBeNull();
  });
});

describe("quests", () => {
  it("ger samma id för samma åtgärd och en MCF-källa", () => {
    const action = { action: "Sätt upp en brandvarnare per våning.", source: "MCF" as const };
    expect(homeActionQuestId(action)).toBe(homeActionQuestId({ ...action }));
    const q = questFromHomeAction(action, "rules");
    expect(q).toMatchObject({ source: "MCF", origin: "rules", linkedGap: q.id });
    expect(q.why).toContain("inte en garanti");
  });
});

function adapter(mode: AiAdapter["mode"], structured: AiAdapter["structured"]): AiAdapter {
  return { mode, label: mode, chat: async () => { throw new Error("ej använd"); }, structured };
}
const image = { media_type: "image/jpeg" as const, data: "TWFu" };

describe("runHomeAnalysis", () => {
  it("utan AI: ingen påhittad analys, inget anrop (bilderna skickas inte)", async () => {
    let called = false;
    const r = await runHomeAnalysis(adapter("none", async () => { called = true; return null; }), defaultState, form, [image]);
    expect(called).toBe(false);
    expect(r.analysis).toBeNull();
    expect(r.error).toBe(NO_AI_HOME);
  });
  it("Serverläge: skickar bilder och fält, tolkar svaret", async () => {
    let sent: { task: string; skill: string | null; input: Record<string, unknown> } | null = null;
    const r = await runHomeAnalysis(
      adapter("server", async (task, skill, input) => {
        sent = { task, skill, input: input as Record<string, unknown> };
        return { data: good, sources: [{ label: "MCF, Värme" }] };
      }),
      defaultState,
      form,
      [image],
    );
    expect(sent).toMatchObject({ task: "bostad", skill: "bostadsanalys" });
    expect(sent!.input.bilder).toEqual([image]);
    expect(r.analysis?.origin).toBe("ai");
    expect(r.sources).toEqual([{ label: "MCF, Värme" }]);
    expect(r.error).toBeUndefined();
  });
  it("ger ett felmeddelande (inga regler) om svaret är oläsligt, vägrar eller nätverket felar", async () => {
    const bad = await runHomeAnalysis(adapter("server", async () => ({ data: { fel: 1 }, sources: [] })), defaultState, form, []);
    expect(bad.analysis).toBeNull();
    expect(bad.error).toContain("fel format");
    const refused = await runHomeAnalysis(
      adapter("server", async () => { throw new AiError("refusal", "AI:n kunde inte svara."); }),
      defaultState, form, [image],
    );
    expect(refused.error).toBe("AI:n kunde inte svara.");
    const down = await runHomeAnalysis(adapter("server", async () => { throw new AiError("network", "x"); }), defaultState, form, []);
    expect(down.analysis).toBeNull();
    expect(down.error).toContain("AI:n kunde inte svara just nu: x");
  });
});
