// Derived community data: progress, competency counts, resources and the area summary.
import { community, competencies } from "../data/community";
import { collectiveQuests } from "../data/quests";
import { places } from "../data/places";
import type { AppState, UnlockableFeature, UserResource } from "../types";

export type SharedResource = UserResource & { ownerLabel: string; isMine: boolean };

/** Members' resources plus the user's own. */
export function getAllResources(state: AppState): SharedResource[] {
  const members = community.members.flatMap((m) =>
    m.resources.map((r) => ({ ...r, ownerLabel: m.displayName, isMine: false })),
  );
  const mine = state.sharedResources.map((r) => ({ ...r, ownerLabel: "Du", isMine: true }));
  return [...members, ...mine];
}

/** How many people (simulated members + the user) share each competency. */
export function getCompetencyCounts(state: AppState): Record<string, number> {
  const counts: Record<string, number> = Object.fromEntries(competencies.map((c) => [c.id, 0]));
  for (const m of community.members) for (const id of m.competencyIds) counts[id] = (counts[id] ?? 0) + 1;
  for (const id of state.sharedCompetencyIds) counts[id] = (counts[id] ?? 0) + 1;
  return counts;
}

export function getCommunityProgress(state: AppState): {
  collectiveDone: number;
  collectiveTotal: number;
  competencies: Record<string, number>;
  resourceCount: number;
} {
  return {
    collectiveDone: collectiveQuests.filter((q) => state.completedQuestIds.includes(q.id)).length,
    collectiveTotal: collectiveQuests.length,
    competencies: getCompetencyCounts(state),
    resourceCount: getAllResources(state).length,
  };
}

/** Neutral area indicator: totals only, never per person. */
export function getAreaSummary(state: AppState): {
  preparations: number;
  competenciesShared: number;
  level: number; // 0–1, used only for the shade of green
} {
  const memberPreps = community.members.reduce((sum, m) => sum + m.preparationsDone, 0);
  const preparations = memberPreps + state.completedQuestIds.length;
  const competenciesShared = Object.values(getCompetencyCounts(state)).reduce((a, b) => a + b, 0);
  const level = Math.min((preparations + competenciesShared) / 80, 1);
  return { preparations, competenciesShared, level };
}

/** Map features from places.json whose quest has been completed. */
export function getUnlockedFeatures(state: AppState): UnlockableFeature[] {
  return places.unlockables.filter((f) => state.completedQuestIds.includes(f.unlockedByQuest));
}

export function getGatheringPoint(state: AppState): UnlockableFeature | null {
  return getUnlockedFeatures(state).find((f) => f.layer === "gathering") ?? null;
}
