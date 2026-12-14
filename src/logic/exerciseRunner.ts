// Runs the exercise and the plan review in Claude mode and falls back to the rule-based versions with a notice
// (same pattern as analysisRunner.ts). Nothing is sent in simulated mode.
import type { AppState } from "../types";
import { buildClaudeContext } from "./ai/context";
import { AiError, type AiAdapter, type AiSource } from "./ai/types";
import { buildScenario, parseAiExercise, parseAiScenario, type ExerciseAnalysis, type Scenario, type ScenarioId } from "./exercise";
import { parseAiPlan, type AiPlanReview } from "./plan";

const FALLBACK_EXERCISE = "visar appens egen övning i stället.";
const FALLBACK_ANALYSIS = "visar appens enkla nyckelordsanalys i stället.";
const FALLBACK_PLAN = "visar appens egen genomgång av planen i stället.";

function notice(e: unknown, fallback: string): string {
  const why = e instanceof AiError && e.code === "refusal" ? `${e.message} Nu ${fallback}` : `Claude kunde inte nås – ${fallback}`;
  return why.charAt(0).toUpperCase() + why.slice(1);
}

export type ScenarioResult = { scenario: Scenario; note?: string };

/** Claude's scenario in Claude mode, otherwise (or on failure) the app's own scenario. */
export async function getScenario(adapter: AiAdapter, state: AppState, id: ScenarioId): Promise<ScenarioResult> {
  const own = buildScenario(id, state);
  try {
    const res = await adapter.structured(
      "ovning-scenario",
      "krisovning",
      {
        uppgift: `Skapa ett övningsscenario av typen "${own.title}" med gruppens namn och platser. Ställ en fråga.`,
        grundscenario: own.text,
      },
      buildClaudeContext(state, "krisovning"),
    );
    if (!res) return { scenario: own };
    const scenario = parseAiScenario(res.data, id, res.sources);
    if (!scenario) return { scenario: own, note: `AI:ns scenario hade fel format – ${FALLBACK_EXERCISE}` };
    return { scenario };
  } catch (e) {
    return { scenario: own, note: notice(e, FALLBACK_EXERCISE) };
  }
}

export type ExerciseResult = {
  /** null = the caller should use the rule-based analysis (see note). */
  analysis: ExerciseAnalysis | null;
  sources: AiSource[];
  note?: string;
};

export async function runAiExercise(adapter: AiAdapter, state: AppState, scenario: Scenario, answer: string): Promise<ExerciseResult> {
  try {
    const res = await adapter.structured(
      "ovning",
      "krisovning",
      { scenario: scenario.text, fragor: scenario.questions, svar: answer },
      buildClaudeContext(state, "krisovning"),
    );
    if (!res) return { analysis: null, sources: [] };
    const analysis = parseAiExercise(res.data);
    if (!analysis) return { analysis: null, sources: [], note: `AI:ns svar hade fel format – ${FALLBACK_ANALYSIS}` };
    return { analysis, sources: res.sources };
  } catch (e) {
    return { analysis: null, sources: [], note: notice(e, FALLBACK_ANALYSIS) };
  }
}

export type PlanReviewResult = {
  review: AiPlanReview | null;
  sources: AiSource[];
  note?: string;
};

/** Asks Claude to review the plan (task "plan", skill gruppplan). null review = show the app's own gaps. */
export async function runAiPlanReview(adapter: AiAdapter, state: AppState): Promise<PlanReviewResult> {
  try {
    const res = await adapter.structured(
      "plan",
      "gruppplan",
      { uppgift: "Gå igenom gruppens plan. Fyll bara i det som går att utläsa ur profilen och planen. Lista luckor och förslag. Lämna fält tomma i stället för att gissa." },
      buildClaudeContext(state, "gruppplan"),
    );
    if (!res) return { review: null, sources: [] };
    const review = parseAiPlan(res.data);
    if (!review) return { review: null, sources: [], note: `AI:ns svar hade fel format – ${FALLBACK_PLAN}` };
    return { review, sources: res.sources };
  } catch (e) {
    return { review: null, sources: [], note: notice(e, FALLBACK_PLAN) };
  }
}
