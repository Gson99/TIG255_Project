// Household progress. Always plain arithmetic on state (spec section 5.4).
import { CATEGORIES, individualQuests } from "../data/quests";
import type { AppState, Category, Quest } from "../types";
import { getActiveTarget } from "./targets";

/** 0–1 for one quest: 1 if done, otherwise partial progress from inventory vs. target. */
export function getQuestProgress(state: AppState, quest: Quest): number {
  if (state.completedQuestIds.includes(quest.id)) return 1;
  if (!quest.targetId) return 0;
  const target = getActiveTarget(state, quest.targetId);
  const have = state.inventory[quest.targetId];
  if (!target || !have || target.value <= 0) return 0;
  return Math.min(have / target.value, 1);
}

export type CategoryProgress = { done: number; total: number };

export function getHouseholdProgress(state: AppState): {
  total: number;
  byCategory: Record<Category, CategoryProgress>;
} {
  const byCategory = Object.fromEntries(
    CATEGORIES.map((c) => [c, { done: 0, total: 0 }]),
  ) as Record<Category, CategoryProgress>;

  let sum = 0;
  for (const q of individualQuests) {
    const p = getQuestProgress(state, q);
    const cat = q.category as Category; // individual quests always have a household category
    byCategory[cat].done += p;
    byCategory[cat].total += 1;
    sum += p;
  }

  return {
    total: individualQuests.length ? sum / individualQuests.length : 0,
    byCategory,
  };
}

/** Number of individual quests marked Klar. */
export function getCompletedIndividualCount(state: AppState): number {
  return individualQuests.filter((q) => state.completedQuestIds.includes(q.id)).length;
}
