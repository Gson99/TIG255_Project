// "Next step" after a quest is done (spec 6). The app's own rules: the next gap or recommended quest,
// found by the app's own rules (analysis, planGaps, recommend). Server mode can add a short chat answer on request.
import { topGaps } from "./analysis";
import { planGapQuestId, planGaps } from "./plan";
import { getRecommendedQuests } from "./recommend";
import type { AiAdapter, AiSource } from "./ai/types";
import type { AppState } from "../types";
import { isSolo } from "./solo";

export type NextStep = {
  kind: "gap" | "plan" | "quest";
  title: string;
  description: string;
  /** Shown under "Varför?": reasoning steps, one per line. */
  why: string[];
  /** Source line shown under "Varför?", e.g. "MCF · Vatten". */
  source: string;
  /** Id of the quest the step belongs to, if the user can mark it done directly. */
  questId?: string;
};

/**
 * The next step for the group. Order: the most important unhandled gap in the home preparedness (water first, MCF),
 * then a gap in the group plan, then the recommended quest. Returns null when nothing is left.
 */
export function suggestNextStep(state: AppState): NextStep | null {
  const gap = topGaps(state, 1)[0];
  if (gap) {
    return {
      kind: "gap",
      title: gap.title,
      description: gap.action,
      why: [gap.description, ...gap.calculation],
      source: `${gap.source}${gap.sourceSection ? ` · ${gap.sourceSection}` : ""}`,
    };
  }
  const names = state.profile.members.map((m) => m.name);
  const planGap = planGaps(state.plan, names, { solo: isSolo(state) }).find((g) => !state.completedQuestIds.includes(planGapQuestId(g.id)));
  if (planGap) {
    return {
      kind: "plan",
      title: planGap.title,
      description: planGap.suggestion,
      why: [planGap.description, planGap.why],
      source: `${planGap.source} · ${planGap.sourceSection}`,
      questId: planGapQuestId(planGap.id),
    };
  }
  const rec = getRecommendedQuests(state, 1)[0];
  if (rec) {
    return {
      kind: "quest",
      title: rec.title,
      description: rec.description,
      why: [rec.why],
      source: rec.sourceType === "mcf" ? `MCF · ${rec.sourceTitle}` : `Förslag från Nära · ${rec.sourceTitle}`,
      questId: rec.id,
    };
  }
  return null;
}

export type AiNextStep = { text: string; sources: AiSource[] };

/** Optional short chat answer from the AI (skill null). Returns null on any failure, so the rule-based step stays. */
export async function askNextStepAi(adapter: AiAdapter, state: AppState, doneTitle: string): Promise<AiNextStep | null> {
  if (adapter.mode !== "server") return null;
  try {
    const answer = await adapter.chat(
      {
        question: `Vi har just klarat uppgiften "${doneTitle}". Vad är nästa steg för vår grupp? Svara kort och ange källa.`,
        history: [],
        state,
        skill: null,
      },
      () => undefined,
    );
    if (answer.refusal || !answer.text.trim()) return null;
    return { text: answer.text, sources: answer.sources };
  } catch {
    return null;
  }
}
