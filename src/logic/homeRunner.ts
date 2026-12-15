// Runs the home analysis with the AI (text answers and, after consent, pictures). There is no made-up fallback:
// if the AI cannot answer, the caller shows the error. Pictures are only passed through here in memory. Nothing is saved.
import type { AppState } from "../types";
import { buildServerContext } from "./ai/context";
import { AiError, type AiAdapter, type AiSource } from "./ai/types";
import { homeInput, parseAiHome, type HomeAnalysis, type HomeForm } from "./homeGuidance";
import type { HomeImage } from "./homeImages";

export type HomeResult = { analysis: HomeAnalysis | null; sources: AiSource[]; error?: string };

export const NO_AI_HOME = "Bostadsanalysen görs av AI:n via servern. Ingen sådan AI är ansluten just nu.";

export async function runHomeAnalysis(adapter: AiAdapter, state: AppState, form: HomeForm, images: HomeImage[]): Promise<HomeResult> {
  if (adapter.mode !== "server") return { analysis: null, sources: [], error: NO_AI_HOME };
  try {
    const res = await adapter.structured("bostad", "bostadsanalys", { ...homeInput(form), bilder: images }, buildServerContext(state, "bostadsanalys"));
    if (!res) return { analysis: null, sources: [], error: NO_AI_HOME };
    const analysis = parseAiHome(res.data);
    if (!analysis) return { analysis: null, sources: [], error: "AI:ns svar hade fel format. Försök igen." };
    return { analysis, sources: res.sources };
  } catch (e) {
    if (e instanceof AiError && e.code === "refusal") return { analysis: null, sources: [], error: e.message };
    return { analysis: null, sources: [], error: `AI:n kunde inte svara just nu: ${e instanceof Error ? e.message : "okänt fel"}` };
  }
}
