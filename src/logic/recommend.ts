// Rule-based recommender (spec 9.1): uncompleted quests, lowest-progress
// categories first, then individual before collective, then file order.
import { quests } from "../data/quests";
import type { AppState, Quest } from "../types";
import { getHouseholdProgress } from "./progress";
import { getCommunityProgress } from "./community";

export function getRecommendedQuests(state: AppState, limit = 3): Quest[] {
  const household = getHouseholdProgress(state).byCategory;
  const community = getCommunityProgress(state);

  const categoryProgress = (q: Quest): number => {
    if (q.category === "Tillsammans") return community.collectiveDone / community.collectiveTotal;
    const c = household[q.category];
    return c.total ? c.done / c.total : 1;
  };

  return quests
    .map((q, index) => ({ q, index }))
    .filter(({ q }) => !state.completedQuestIds.includes(q.id))
    .sort(
      (a, b) =>
        categoryProgress(a.q) - categoryProgress(b.q) ||
        (a.q.scope === b.q.scope ? 0 : a.q.scope === "individual" ? -1 : 1) ||
        a.index - b.index,
    )
    .slice(0, limit)
    .map(({ q }) => q);
}
