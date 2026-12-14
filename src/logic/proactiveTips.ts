// Proactive tips (spec section 6). Pure and rule-based: no AI is called here. The tips reuse what already exists:
// topGaps (analysis), suggestNextStep (nextStep), planGaps (plan) and placesWithoutShelter (groupShelters).
// Every tip has a "why" with its source. The user can dismiss a tip ("Inte nu"); the ids are saved in state.dismissedTips.
import { SHELTER_NEAR_RADIUS_METERS } from "../config";
import type { AppState, CustomQuest } from "../types";
import { topGaps } from "./analysis";
import { questFromPlanGap } from "./customQuests";
import { missingText, placesWithoutShelter, placeTitle, SHELTER_REMINDER, SHELTER_USE_NOTE, type PlaceShelterInfo } from "./groupShelters";
import { suggestNextStep } from "./nextStep";
import { planGapQuestId, planGaps, planIsEmpty } from "./plan";

export type TipWhere = "karta" | "beredskap";

export type TipAction =
  /** Scrolls to a section on the same page (the section has this id). */
  | { kind: "scroll"; label: string; targetId: string }
  /** Adds a quest ("Gör till uppgift"). */
  | { kind: "quest"; label: string; quest: CustomQuest };

export type ProactiveTip = {
  /** Stable, so that a dismissed tip stays dismissed. */
  id: string;
  /** Which view the tip belongs in. */
  where: TipWhere;
  text: string;
  /** "MCF", "Ready Together" or "AI-förslag". */
  label: "MCF" | "Ready Together" | "AI-förslag";
  /** Shown under "Varför?": reasoning, one line per item. */
  why: string[];
  /** Source line under "Varför?", e.g. "Ready Together · Platser och lokaler". */
  source: string;
  actions: TipAction[];
  /** Lower comes first. */
  priority: number;
};

/** How many tips are shown at the same time in one view. */
export const MAX_VISIBLE_TIPS = 3;

/** The plan gaps that become a tip: backup meeting place and who contacts whom (spec 6). */
const PLAN_TIP_GAPS = ["backup", "same-place", "contacts", "times"];

function shelterTip(infos: PlaceShelterInfo[]): ProactiveTip | null {
  const missing = placesWithoutShelter(infos);
  if (missing.length === 0) return null;
  const names = missing.map((m) => placeTitle(m.place));
  const quest: CustomQuest = {
    id: "tip-shelter-missing",
    title: "Prata om skydd där inget skyddsrum finns nära",
    description: `Prata i gruppen om vad var och en gör vid ${names.join(", ")}, till exempel vilket annat skyddande utrymme som finns nära.`,
    why: `Inget skyddsrum hittades inom ${SHELTER_NEAR_RADIUS_METERS} meter fågelvägen från ${names.join(", ")}.`,
    category: "Kunskap och planering",
    source: "AI-förslag",
    origin: "rules",
    linkedGap: "tip-shelter-missing",
    sourceSection: "Skyddsrum",
    mapPlace: "shelter",
  };
  return {
    id: "shelter-missing",
    where: "karta",
    text: `Inget skyddsrum hittades nära: ${names.join(", ")}. Prata om vad ni gör där.`,
    label: "MCF",
    why: [
      ...missing.map((m) => missingText(m)),
      "MCF: vid flyglarm går du till närmaste skyddsrum eller annat skyddande utrymme där du är, till exempel en källare, en tunnel eller tunnelbanan.",
      SHELTER_REMINDER,
      `Appen vet inte om ett annat utrymme ger bättre skydd. ${SHELTER_USE_NOTE}`,
    ],
    source: "MCF · Skyddsrum (och MCF, öppna data om skyddsrum)",
    actions: [{ kind: "quest", label: "Gör till uppgift", quest }],
    priority: 20,
  };
}

/**
 * The tips that fit the situation right now, most important first, without the ones the user has dismissed.
 * shelterInfo = nearest shelter per place of the group, only when real shelter data is shown (null = no map tips).
 */
export function proactiveTips(state: AppState, shelterInfo: PlaceShelterInfo[] | null = null): ProactiveTip[] {
  const tips: ProactiveTip[] = [];

  // 1. After the interview: the three most important gaps (the same ones as under "Viktigast just nu").
  const gaps = state.profile.interviewDone ? topGaps(state, 3) : [];
  if (gaps.length > 0) {
    const first = gaps[0];
    tips.push({
      id: "top-gaps",
      where: "beredskap",
      text: `De viktigaste sakerna just nu: ${gaps.map((g) => g.title).join(", ")}.`,
      label: first.source,
      why: [first.description, ...first.calculation],
      source: `${first.source}${first.sourceSection ? ` · ${first.sourceSection}` : ""}`,
      actions: [{ kind: "scroll", label: "Visa dem", targetId: "viktigast" }],
      priority: 10,
    });
  }

  // 2. After a quest is done: the next step. If the next step is the top gap, tip 1 already says so.
  if (state.completedQuestIds.length > 0) {
    const step = suggestNextStep(state);
    if (step && !(step.kind === "gap" && gaps.length > 0)) {
      tips.push({
        id: "next-step",
        where: "beredskap",
        text: `Nästa steg: ${step.title}.`,
        label: step.source.startsWith("MCF") ? "MCF" : step.source.startsWith("Ready Together") ? "Ready Together" : "AI-förslag",
        why: step.why,
        source: step.source,
        actions: [{ kind: "scroll", label: step.kind === "plan" ? "Öppna planen" : step.kind === "gap" ? "Visa analysen" : "Visa uppdragen", targetId: step.kind === "plan" ? "var-plan" : step.kind === "gap" ? "analys" : "uppdrag" }],
        priority: 15,
      });
    }
  }

  // 3. A member has no shelter near a usual place: tip on the map.
  if (shelterInfo) {
    const tip = shelterTip(shelterInfo);
    if (tip) tips.push(tip);
  }

  // 4. The plan has no backup meeting place, or no "who contacts whom".
  if (state.profile.interviewDone || !planIsEmpty(state.plan)) {
    const names = state.profile.members.map((m) => m.name);
    for (const gap of planGaps(state.plan, names)) {
      if (!PLAN_TIP_GAPS.includes(gap.id) || state.completedQuestIds.includes(planGapQuestId(gap.id))) continue;
      tips.push({
        id: `plan-${gap.id}`,
        where: "beredskap",
        text: `${gap.title}. ${gap.suggestion}`,
        label: gap.source,
        why: [gap.description, gap.why],
        source: `${gap.source} · ${gap.sourceSection}`,
        actions: [
          { kind: "scroll", label: "Öppna planen", targetId: "var-plan" },
          { kind: "quest", label: "Gör till uppgift", quest: questFromPlanGap(gap) },
        ],
        priority: 30 + gap.priority,
      });
    }
  }

  return tips.filter((t) => !state.dismissedTips.includes(t.id)).sort((a, b) => a.priority - b.priority);
}

/** The tips for one view, at most `max` at the same time. */
export function tipsFor(tips: ProactiveTip[], where: TipWhere, max: number = MAX_VISIBLE_TIPS): ProactiveTip[] {
  return tips.filter((t) => t.where === where).slice(0, max);
}

export function dismissTip(state: AppState, id: string): AppState {
  return state.dismissedTips.includes(id) ? state : { ...state, dismissedTips: [...state.dismissedTips, id] };
}

/** "Visa avfärdade tips igen". */
export function restoreTips(state: AppState): AppState {
  return state.dismissedTips.length === 0 ? state : { ...state, dismissedTips: [] };
}
