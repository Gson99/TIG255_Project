import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import { AiError, type AiAdapter } from "./ai/types";
import {
  claimsSafe,
  HOME_DISCLAIMER,
  homeActionQuestId,
  homeInput,
  parseAiHome,
  questFromHomeAction,
  simulatedHomeGuidance,
  SIMULATED_NOTE,
  type HomeForm,
} from "./homeGuidance";
import { runHomeAnalysis } from "./homeRunner";

const form: HomeForm = { housing: "lägenhet", floors: "3", windows: "5 fönster mot söder", basement: "ja" };

const alltext = (a: ReturnType<typeof simulatedHomeGuidance>) =>
  [a.summary, ...a.risks, ...a.rooms.flatMap((r) => [r.room, r.reason]), ...a.actions.map((x) => x.action), ...a.notSeen, a.disclaimer].join("\n");

describe("simulatedHomeGuidance", () => {
  it("ger MCF-råd utifrån fälten", () => {
    const g = simulatedHomeGuidance(form);
    expect(g.origin).toBe("simulated");
    expect(g.actions.map((a) => a.action).join("\n")).toMatch(/brandvarnare på varje våning \(ni har 3 våningar\)/);
    expect(g.actions.map((a) => a.action).join("\n")).toMatch(/brandsläckare och en brandfilt/);
    expect(g.actions.map((a) => a.action).join("\n")).toMatch(/värmerum|filtar för fönstren/);
    expect(g.actions.every((a) => a.source === "MCF")).toBe(true);
    expect(g.rooms.map((r) => r.room)).toContain("Källaren");
    expect(g.rooms[0].reason).toContain("utan fönster");
  });
  it("tar bara med källaren om den finns, och säger vad som inte kan bedömas", () => {
    const g = simulatedHomeGuidance({ ...form, basement: "vet ej", windows: "" });
    expect(g.rooms.map((r) => r.room)).not.toContain("Källaren");
    expect(g.notSeen.join("\n")).toContain("källare");
    expect(g.notSeen.join("\n")).toContain("konstruktion");
  });
  it("säger aldrig att något är säkert och alltid att det inte är en garanti", () => {
    for (const f of [form, { ...form, basement: "nej" as const, floors: "" }]) {
      const g = simulatedHomeGuidance(f);
      expect(alltext(g)).not.toMatch(/säkert/i);
      expect(g.disclaimer).toBe(HOME_DISCLAIMER);
      expect(g.disclaimer).toContain("inte en garanti");
    }
  });
  it("skickar bara fälten till Claude, inte bilddata", () => {
    const input = homeInput(form);
    expect(input).toMatchObject({ bostadstyp: "lägenhet", vaningsplan: "3", kallare: "ja" });
    expect(JSON.stringify(input)).not.toContain("base64");
  });
});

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
  it("simulerat läge: regler, notis och inget anrop (bilderna skickas inte)", async () => {
    let called = false;
    const r = await runHomeAnalysis(adapter("simulated", async () => { called = true; return null; }), defaultState, form, [image]);
    expect(called).toBe(false);
    expect(r.analysis.origin).toBe("simulated");
    expect(r.note).toBe(SIMULATED_NOTE);
    expect(SIMULATED_NOTE).toContain("Bilderna analyseras bara i Claude-läge");
  });
  it("Claude-läge: skickar bilder och fält, tolkar svaret", async () => {
    let sent: { task: string; skill: string | null; input: Record<string, unknown> } | null = null;
    const r = await runHomeAnalysis(
      adapter("claude", async (task, skill, input) => {
        sent = { task, skill, input: input as Record<string, unknown> };
        return { data: good, sources: [{ label: "MCF, Värme" }] };
      }),
      defaultState,
      form,
      [image],
    );
    expect(sent).toMatchObject({ task: "bostad", skill: "bostadsanalys" });
    expect(sent!.input.bilder).toEqual([image]);
    expect(r.analysis.origin).toBe("ai");
    expect(r.sources).toEqual([{ label: "MCF, Värme" }]);
    expect(r.note).toBeUndefined();
  });
  it("faller tillbaka på reglerna om svaret är oläsligt, vägrar eller nätverket felar", async () => {
    const bad = await runHomeAnalysis(adapter("claude", async () => ({ data: { fel: 1 }, sources: [] })), defaultState, form, []);
    expect(bad.analysis.origin).toBe("simulated");
    expect(bad.note).toContain("kunde inte användas");
    const refused = await runHomeAnalysis(
      adapter("claude", async () => { throw new AiError("refusal", "AI:n kunde inte svara."); }),
      defaultState, form, [image],
    );
    expect(refused.note).toContain("AI:n kunde inte svara.");
    expect(refused.note).toContain(SIMULATED_NOTE);
    const down = await runHomeAnalysis(adapter("claude", async () => { throw new AiError("network", "x"); }), defaultState, form, []);
    expect(down.analysis.origin).toBe("simulated");
    expect(down.note).toContain("Claude kunde inte nås");
  });
});
