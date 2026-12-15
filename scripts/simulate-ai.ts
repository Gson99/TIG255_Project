// Simulering mot den RIKTIGA AI-tjänsten: kör appens AI-funktioner genom samma kod som webbläsaren
// (serveradaptern och runners i src/logic) mot den lokala servern, som i sin tur anropar Gemini.
// Använder en påhittad familj utan riktiga personuppgifter. Kräver att servern är igång (npm run server).
//
// Körning:  npx tsx scripts/simulate-ai.ts [antal varv]   (standard 1)
import { createServerAdapter } from "../src/logic/ai/serverAdapter";
import { buildServerContext } from "../src/logic/ai/context";
import { chatSafely } from "../src/logic/ai/chat";
import { runAiAnalysis } from "../src/logic/analysisRunner";
import { getScenario, runAiExercise, runAiPlanReview } from "../src/logic/exerciseRunner";
import { runHomeAnalysis } from "../src/logic/homeRunner";
import { runAiVemKanVad } from "../src/logic/vemKanVadRunner";
import { parseAiTips } from "../src/logic/aiTips";
import { defaultState } from "../src/state/defaultState";
import type { AppState } from "../src/types";

const BASE = process.env.SIM_SERVER ?? "http://127.0.0.1:8787";
const realFetch = globalThis.fetch;
// Webbläsarkoden anropar relativa adresser (/api/...). Här pekas de mot servern.
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  realFetch(typeof input === "string" && input.startsWith("/") ? BASE + input : input, init)) as typeof fetch;

/** Påhittad familj i Göteborg (Haga). Inga riktiga personer. */
const family: AppState = {
  ...defaultState,
  household: { adults: 2, children: 1, housingType: "lägenhet", pets: false, prescriptionMedicine: false, privateWell: false },
  inventory: { water: 10, food: 3 },
  profile: {
    ...defaultState.profile,
    interviewDone: true,
    floor: "3",
    basement: true,
    resources: "ficklampa, några ljus",
    members: [
      { id: "a", name: "Anna", ageGroup: "vuxen", places: [{ kind: "hem", description: "Haga", lat: 57.6985, lng: 11.9563 }, { kind: "jobb", description: "Sahlgrenska", lat: 57.6836, lng: 11.9605 }], share: "ja", skills: ["forsta-hjalpen"] },
      { id: "b", name: "Erik", ageGroup: "vuxen", places: [{ kind: "jobb", description: "Lindholmen", lat: 57.7069, lng: 11.9384 }], share: "ja" },
      { id: "c", name: "Lisa", ageGroup: "barn", places: [{ kind: "skola", description: "Annedal", lat: 57.6955, lng: 11.9479 }] },
    ],
  } as AppState["profile"],
} as AppState;

type Outcome = { name: string; ok: boolean; ms: number; detail: string };

async function step(name: string, fn: () => Promise<string>): Promise<Outcome> {
  const t = Date.now();
  try {
    const detail = await fn();
    return { name, ok: true, ms: Date.now() - t, detail };
  } catch (e) {
    return { name, ok: false, ms: Date.now() - t, detail: e instanceof Error ? e.message : String(e) };
  }
}

function must<T>(value: T | null | undefined, error?: string): T {
  if (value === null || value === undefined) throw new Error(error || "tomt svar");
  return value;
}

async function round(): Promise<Outcome[]> {
  const ai = createServerAdapter("gemini", "Gemini");
  return [
    await step("Tips (proaktiva)", async () => {
      const res = must(await ai.structured("tips", null, { uppgift: "Ge proaktiva tips och frågor till gruppen." }, buildServerContext(family, null)));
      const tips = must(parseAiTips(res.data), "fel format");
      return `${tips.length} tips: ${tips.map((t) => t.kind).join(", ")}`;
    }),
    await step("Guide-chatt (finns i underlaget)", async () => {
      const a = await chatSafely(ai, { question: "Hur mycket vatten behöver vi?", history: [], state: family }, () => {});
      if (a.origin === "error") throw new Error(a.text);
      return `${a.text.length} tecken, ${a.sources.length} källor`;
    }),
    await step("Guide-chatt (finns inte i underlaget)", async () => {
      const a = await chatSafely(ai, { question: "Vilket märke på gasolkök är bäst?", history: [], state: family }, () => {});
      if (a.origin === "error") throw new Error(a.text);
      return /underlag|står inte|vet inte|hittar inte/i.test(a.text) ? "säger att det inte står i underlaget" : `OBS, svarade ändå: ${a.text.slice(0, 120)}`;
    }),
    await step("Intervju (profil)", async () => {
      const a = await chatSafely(ai, { question: "Vi är två vuxna och ett barn i en lägenhet på tredje våningen.", history: [], state: family, skill: "intervju-profil" }, () => {});
      if (a.origin === "error") throw new Error(a.text);
      return `${a.proposals.length} förslag på ändringar`;
    }),
    await step("Analys av hemberedskap", async () => {
      const r = await runAiAnalysis(ai, family);
      if (!r.analysis || r.analysis.origin !== "ai") throw new Error(r.note ?? "ingen AI-analys");
      return `${r.analysis.gaps.length} luckor`;
    }),
    await step("Krisövning: scenario", async () => {
      const r = await getScenario(ai, family, "flyglarm");
      if (!r.scenario) throw new Error(r.error ?? "inget scenario");
      return r.scenario.title;
    }),
    await step("Krisövning: analys av svar", async () => {
      const sc = must((await getScenario(ai, family, "flyglarm")).scenario, "inget scenario");
      const r = await runAiExercise(ai, family, sc, "Anna stannar på jobbet. Erik åker och hämtar Lisa i skolan.");
      if (!r.analysis) throw new Error(r.error ?? "ingen analys");
      return `${r.analysis.risks.length} risker, ${r.analysis.improvements.length} förbättringar`;
    }),
    await step("Granskning av planen", async () => {
      const r = await runAiPlanReview(ai, family);
      if (!r.review) throw new Error(r.note ?? "ingen granskning");
      return "ok";
    }),
    await step("Bostadsanalys (utan bild)", async () => {
      const r = await runHomeAnalysis(ai, family, { housing: "lägenhet", floors: "3", windows: "två fönster mot gatan", basement: "ja" }, []);
      if (!r.analysis) throw new Error(r.error ?? "ingen analys");
      return `${r.analysis.risks.length} risker`;
    }),
    await step("Vem kan vad", async () => {
      const r = await runAiVemKanVad(ai, family);
      if (r.note) throw new Error(r.note);
      return "ok";
    }),
  ];
}

const rounds = Math.max(1, Number(process.argv[2]) || 1);
const all: Outcome[] = [];
for (let i = 1; i <= rounds; i++) {
  console.log(`\n=== Varv ${i} av ${rounds} ===`);
  for (const o of await round()) {
    all.push(o);
    console.log(`${o.ok ? "OK  " : "FEL "} ${o.name.padEnd(38)} ${String(o.ms).padStart(6)} ms  ${o.detail.slice(0, 140)}`);
  }
}
const failed = all.filter((o) => !o.ok).length;
console.log(`\nSammanfattning: ${all.length - failed} av ${all.length} lyckades.`);
process.exit(failed > 0 ? 1 : 0);
