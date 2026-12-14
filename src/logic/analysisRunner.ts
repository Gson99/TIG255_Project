// Runs the analysis in Claude mode and falls back to the rule-based one with a notice (spec 4.2).
import type { AppState } from "../types";
import { parseAiAnalysis, type Analysis } from "./analysis";
import { buildClaudeContext } from "./ai/context";
import { AiError, type AiAdapter, type AiSource } from "./ai/types";

export type AiAnalysisResult = {
  analysis: Analysis | null;
  sources: AiSource[];
  /** Swedish notice, set when the rule-based analysis is shown instead. */
  note?: string;
};

const FALLBACK = "visar appens egen uträkning i stället.";

/** analysis is null when the caller should show the rule-based analysis (see note). */
export async function runAiAnalysis(adapter: AiAdapter, state: AppState): Promise<AiAnalysisResult> {
  try {
    const res = await adapter.structured(
      "analys",
      "hemberedskapsanalys",
      { uppgift: "Jämför gruppens profil och resurser med MCF:s checklistor. Visa uträkningen steg för steg och lista bristerna efter vikt." },
      buildClaudeContext(state, "hemberedskapsanalys"),
    );
    if (!res) return { analysis: null, sources: [] };
    const analysis = parseAiAnalysis(res.data);
    if (!analysis) return { analysis: null, sources: [], note: `AI:ns svar hade fel format – ${FALLBACK}` };
    return { analysis, sources: res.sources };
  } catch (e) {
    const why = e instanceof AiError && e.code === "refusal" ? `${e.message} Nu ${FALLBACK}` : `Claude kunde inte nås – ${FALLBACK}`;
    return { analysis: null, sources: [], note: why.charAt(0).toUpperCase() + why.slice(1) };
  }
}
