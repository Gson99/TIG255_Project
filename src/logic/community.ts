// Derived community data: progress and the user's own shared resources and competencies.
// There are no made-up neighbours: everything here comes from what the user has entered on this device.
import { collectiveQuests } from "../data/quests";
import type { AppState, UserResource } from "../types";

export type SharedResource = UserResource & { ownerLabel: string; isMine: boolean };

/** The resources the user has marked as shareable. */
export function getAllResources(state: AppState): SharedResource[] {
  return state.sharedResources.map((r) => ({ ...r, ownerLabel: "Du", isMine: true }));
}

export function getCommunityProgress(state: AppState): {
  collectiveDone: number;
  collectiveTotal: number;
  /** Competency id -> 1 if the user has offered it. */
  competencies: Record<string, number>;
  resourceCount: number;
} {
  return {
    collectiveDone: collectiveQuests.filter((q) => state.completedQuestIds.includes(q.id)).length,
    collectiveTotal: collectiveQuests.length,
    competencies: Object.fromEntries(state.sharedCompetencyIds.map((id) => [id, 1])),
    resourceCount: state.sharedResources.length,
  };
}

/** What the user shares with the neighbourhood (resources and competencies). Everything is voluntary. */
export function countShared(state: AppState): number {
  return state.sharedResources.length + state.sharedCompetencyIds.length;
}

/** Withdraws every offer at once. Nothing else in the state is touched. */
export function withdrawAllShared(state: AppState): AppState {
  return { ...state, sharedResources: [], sharedCompetencyIds: [] };
}

const STREET_WORD = "(?:gatan|vägen|gränd|torget|allén|backen|stigen)";

/** True if the text looks like a street address or a phone number. A hint to the user, not a guarantee. */
export function looksLikeAddress(text: string): boolean {
  // Street word followed by a number (also without a space), or a phone number with dashes or spaces in it.
  return new RegExp(`\\b${STREET_WORD}\\s*\\d+|\\w${STREET_WORD}\\s*\\d+|\\b0\\d{1,3}[-\\s]?\\d(?:[-\\s]?\\d){5,}|\\+46`, "i").test(text);
}
