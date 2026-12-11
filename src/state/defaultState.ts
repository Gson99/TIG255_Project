import type { AppState } from "../types";

/** Fixed first line of "Vår plan" (based on MCF guidance). Never stored, always shown. */
export const PLAN_FIXED_LINE =
  "Vid flyglarm går var och en genast till närmaste skydd. Vi letar inte efter varandra.";

export const PLAN_TEMPLATE = [
  "Var samlas vi?",
  "",
  "",
  "Vem hämtar barnen?",
  "",
  "",
  "Var finns krislådan och viktiga papper?",
  "",
  "",
  "Vem ringer vi?",
  "",
].join("\n");

/** Starting point for the demo. "Återställ demodata" restores this. */
export const defaultState: AppState = {
  version: 1,
  household: {
    adults: 1,
    children: 0,
    housingType: "lägenhet",
    pets: false,
    prescriptionMedicine: false,
    privateWell: false,
  },
  dayLocationId: null,
  targetOverrides: {},
  inventory: {},
  householdPlan: PLAN_TEMPLATE,
  completedQuestIds: [],
  sharedCompetencyIds: [],
  sharedResources: [],
};
