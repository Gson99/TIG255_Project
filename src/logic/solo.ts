// "Ensamläge" (persona test 2026-12-22, Sara): someone who lives alone gets "du" instead of "ni"/"gruppen",
// and no parts about children or dividing tasks. Pure code, so it can be tested.
import { PLAN_TEMPLATE, PLAN_TEMPLATE_NO_KIDS } from "../state/defaultState";
import type { AppState } from "../types";

type Group = Pick<AppState, "household" | "profile">;

/** One adult, no children, and at most one member who lives at home. For texts about home, supplies and purchases. */
export function livesAlone(state: Group): boolean {
  const atHome = state.profile.members.filter((m) => !m.livesElsewhere);
  return state.household.adults === 1 && state.household.children === 0 && atHome.length <= 1;
}

/** Alone in the group too: nobody to share a plan or tasks with, not even someone living elsewhere. */
export function isSolo(state: Group): boolean {
  return livesAlone(state) && !state.profile.members.some((m) => m.livesElsewhere);
}

/** True if the notes are still one of the empty templates. */
export function isPlanTemplate(text: string): boolean {
  const t = text.trim();
  return t === PLAN_TEMPLATE.trim() || t === PLAN_TEMPLATE_NO_KIDS.trim();
}

/** The empty template that fits the household: without "Vem hämtar barnen?" when there are no children. */
export function planTemplateFor(state: Pick<AppState, "household">): string {
  return state.household.children > 0 ? PLAN_TEMPLATE : PLAN_TEMPLATE_NO_KIDS;
}
