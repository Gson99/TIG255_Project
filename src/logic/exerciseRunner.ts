import { errorText } from "./ai/chat";
// Runs the exercise (scenario and analysis) with the AI, and the plan review. The exercise has no made-up fallback:
// if the AI cannot answer, the caller shows the error. The plan review falls back to the app's own plan check.
import type { AppState } from "../types";
import { buildServerContext } from "./ai/context";
import { AiError, type AiAdapter, type AiSource } from "./ai/types";
import { buildScenario, parseAiExercise, parseAiScenario, type ExerciseAnalysis, type Scenario, type ScenarioId } from "./exercise";
import { parseAiPlan, type AiPlanReview } from "./plan";

const FALLBACK_PLAN = "visar appens egen genomgång av planen i stället.";

function notice(e: unknown, fallback: string): string {
  const why = e instanceof AiError && e.code === "refusal" ? `${e.message} Nu ${fallback}` : `AI:n kunde inte nås – ${fallback}`;
  return why.charAt(0).toUpperCase() + why.slice(1);
}

export type ScenarioResult = { scenario: Scenario | null; error?: string };

const NO_AI_EXERCISE = "Övningen görs av AI:n via servern. Ingen sådan AI är ansluten just nu.";

function errorOf(e: unknown): string {
  if (e instanceof AiError && e.code === "refusal") return e.message;
  return errorText("AI:n", e);
}

/**
 * The AI's scenario, built on the chosen type and the group's names and places. If the AI is missing or fails,
 * the app's own scenario (same names and places, origin "rules") is returned with a short notice, so the
 * exercise always works (persona test 2026-12-17).
 */
export async function getScenario(adapter: AiAdapter, state: AppState, id: ScenarioId): Promise<ScenarioResult> {
  const own = buildScenario(id, state);
  const ownWith = (why: string): ScenarioResult => ({ scenario: own, error: `${why} Här är appens egen version av övningen.` });
  if (adapter.mode !== "server") return ownWith("Ingen AI är ansluten.");
  try {
    const res = await adapter.structured(
      "ovning-scenario",
      "krisovning",
      {
        uppgift: `Skapa ett övningsscenario av typen "${own.title}" med gruppens namn och platser. Ställ en fråga.`,
        grundscenario: own.text,
      },
      buildServerContext(state, "krisovning"),
    );
    if (!res) return ownWith("Ingen AI är ansluten.");
    const scenario = parseAiScenario(res.data, id, res.sources);
    if (!scenario) return ownWith("AI:ns scenario hade fel format.");
    return { scenario };
  } catch (e) {
    return e instanceof AiError && e.code === "refusal" ? ownWith(e.message) : ownWith("AI:n hann inte anpassa scenariot.");
  }
}

export type ExerciseResult = {
  /** null = the AI could not answer (see error). */
  analysis: ExerciseAnalysis | null;
  sources: AiSource[];
  error?: string;
};

export async function runAiExercise(adapter: AiAdapter, state: AppState, scenario: Scenario, answer: string): Promise<ExerciseResult> {
  try {
    const res = await adapter.structured(
      "ovning",
      "krisovning",
      { scenario: scenario.text, fragor: scenario.questions, svar: answer },
      buildServerContext(state, "krisovning"),
    );
    if (!res) return { analysis: null, sources: [], error: NO_AI_EXERCISE };
    const analysis = parseAiExercise(res.data);
    if (!analysis) return { analysis: null, sources: [], error: "AI:ns analys hade fel format. Försök igen." };
    return { analysis, sources: res.sources };
  } catch (e) {
    return { analysis: null, sources: [], error: errorOf(e) };
  }
}

export type PlanReviewResult = {
  review: AiPlanReview | null;
  sources: AiSource[];
  note?: string;
};

/** Asks the AI to review the plan (task "plan", skill gruppplan). null review = show the app's own gaps. */
export async function runAiPlanReview(adapter: AiAdapter, state: AppState): Promise<PlanReviewResult> {
  try {
    const res = await adapter.structured(
      "plan",
      "gruppplan",
      { uppgift: "Gå igenom gruppens plan. Fyll bara i det som går att utläsa ur profilen och planen. Lista luckor och förslag. Lämna fält tomma i stället för att gissa." },
      buildServerContext(state, "gruppplan"),
    );
    if (!res) return { review: null, sources: [] };
    const review = parseAiPlan(res.data);
    if (!review) return { review: null, sources: [], note: `AI:ns svar hade fel format – ${FALLBACK_PLAN}` };
    return { review, sources: res.sources };
  } catch (e) {
    return { review: null, sources: [], note: notice(e, FALLBACK_PLAN) };
  }
}
