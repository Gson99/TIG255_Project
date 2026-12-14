// What the frontend sends to the backend as context (spec 9: only what is needed).
// The shape matches the backend tools hamta_profil, hamta_karta, hamta_plan (server/tools.ts).
import { quests } from "../../data/quests";
import { PLAN_TEMPLATE } from "../../state/defaultState";
import type { AppState } from "../../types";
import { planIsEmpty, toAiPlan } from "../plan";
import { toAiProfile } from "../profile";
import { analyzeGroupShelters, groupPlaces, shelterAiContext } from "../groupShelters";
import { getLatestShelterSnapshot } from "../shelterClient";
import { getDayLocation, getMyNearestShelters } from "../shelters";

export type ClaudeContext = {
  profile: Record<string, unknown>;
  plan: unknown;
  map: unknown;
  quests: unknown;
};

/** Skills that only need the profile (and for the analysis, the quests). */
const PROFILE_ONLY = new Set(["intervju-profil"]);
const NO_PLAN_OR_MAP = new Set(["intervju-profil", "hemberedskapsanalys", "bostadsanalys", "vem-kan-vad"]);

/**
 * The profile never contains health data, special needs or medicine without consent (see toAiProfile).
 * The plan and the map are left out for skills that do not use them.
 */
export function buildClaudeContext(
  state: AppState,
  skill?: string | null,
  opts: { sheltersTimedOut?: boolean } = {},
): ClaudeContext {
  const key = skill ?? "";
  const planText = state.householdPlan.trim() === PLAN_TEMPLATE.trim() ? null : state.householdPlan;
  const hasPlan = !planIsEmpty(state.plan) || planText !== null;
  const day = getDayLocation(state.dayLocationId);
  // Real shelter data (MCF) for the members' places, if they have points on the map and the shelters are fetched.
  const realShelters = getLatestShelterSnapshot(state);
  const realMap = realShelters ? shelterAiContext(analyzeGroupShelters(groupPlaces(state), realShelters.shelters), realShelters) : null;
  const meeting = [
    { typ: "mötesplats", place: state.plan.meetingPlace },
    { typ: "reservmötesplats", place: state.plan.backupPlace },
  ].flatMap((m) => (m.place ? [{ typ: m.typ, namn: m.place.name }] : []));
  return {
    profile: toAiProfile(state),
    // Phone numbers (state.phoneBook) are never part of the context.
    plan: NO_PLAN_OR_MAP.has(key) || !hasPlan ? null : { ...toAiPlan(state.plan), ...(planText !== null ? { text: planText } : {}) },
    map: NO_PLAN_OR_MAP.has(key)
      ? null
      : {
          ...(opts.sheltersTimedOut && !realMap
            ? { skyddsrum_status: "Skyddsrumsdata från MCF hann inte hämtas. Ange inga avstånd eller skyddsrum; säg att uppgifterna saknas just nu." }
            : {}),
          ...(realMap
            ? { skyddsrum: realMap }
            : {
                kalla: "Exempeldata i appen (fiktiva platser). Inte verkliga skyddsrum.",
                dagplats: day ? day.name : null,
                narmaste_skydd: getMyNearestShelters(state.dayLocationId).map((s) => ({
                  fran: s.from,
                  skyddsrum: s.shelter.name,
                  meter_fagelvagen: s.meters,
                })),
              }),
          motesplatser: meeting,
        },
    quests: PROFILE_ONLY.has(key)
      ? null
      : {
          klara_uppdrag: quests.filter((q) => state.completedQuestIds.includes(q.id)).map((q) => q.title),
          egna_uppdrag: state.customQuests.map((q) => ({
            id: q.id,
            titel: q.title,
            klar: state.completedQuestIds.includes(q.id),
          })),
        },
  };
}
