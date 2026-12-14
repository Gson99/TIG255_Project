// Runs the home analysis: in Claude mode with pictures, otherwise (or on failure) the rule-based guidance with a notice.
// Pictures are only passed through here in memory. Nothing is saved.
import type { AppState } from "../types";
import { buildClaudeContext } from "./ai/context";
import { AiError, type AiAdapter, type AiSource } from "./ai/types";
import { homeInput, parseAiHome, simulatedHomeGuidance, SIMULATED_NOTE, type HomeAnalysis, type HomeForm } from "./homeGuidance";
import type { HomeImage } from "./homeImages";

export type HomeResult = { analysis: HomeAnalysis; sources: AiSource[]; note?: string };

const FALLBACK = "visar allmän vägledning från MCF utifrån dina svar i stället.";

export async function runHomeAnalysis(adapter: AiAdapter, state: AppState, form: HomeForm, images: HomeImage[]): Promise<HomeResult> {
  const own = simulatedHomeGuidance(form);
  if (adapter.mode !== "claude") return { analysis: own, sources: [], note: SIMULATED_NOTE };
  try {
    const res = await adapter.structured("bostad", "bostadsanalys", { ...homeInput(form), bilder: images }, buildClaudeContext(state, "bostadsanalys"));
    if (!res) return { analysis: own, sources: [], note: SIMULATED_NOTE };
    const analysis = parseAiHome(res.data);
    if (!analysis) return { analysis: own, sources: [], note: `AI:ns svar kunde inte användas – ${FALLBACK} ${SIMULATED_NOTE}` };
    return { analysis, sources: res.sources };
  } catch (e) {
    const why = e instanceof AiError && e.code === "refusal" ? `${e.message} Nu ${FALLBACK}` : `Claude kunde inte nås – ${FALLBACK}`;
    return { analysis: own, sources: [], note: `${why.charAt(0).toUpperCase()}${why.slice(1)} ${SIMULATED_NOTE}` };
  }
}
