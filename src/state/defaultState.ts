import type { AppState, GroupPlan, OkayStatus, Profile } from "../types";

/**
 * Suggested first line of "Vår plan". "Vid flyglarm går var och en genast till närmaste skydd" is the group's own
 * agreement and an AI suggestion, not official advice from MCF or any other authority.
 */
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

/** The template for households without children (persona test 2026-12-22: "Vem hämtar barnen?" with 0 children). */
export const PLAN_TEMPLATE_NO_KIDS = ["Var samlas vi?", "", "", "Var finns krislådan och viktiga papper?", "", "", "Vem ringer vi?", ""].join("\n");
/** Empty group plan: every field is optional. */
export const emptyPlan: GroupPlan = {
  shelterAgreement: "",
  okayHow: "",
  networkDown: "",
  contacts: [],
  meetingPlace: null,
  backupPlace: null,
  ifMeetingUnreachable: "",
  responsibilities: [],
  papersLocation: "",
};

export const emptyOkay: OkayStatus = { me: null, members: {} };

/** Empty profile: every field is optional. */
export const emptyProfile: Profile = {
  members: [],
  floor: "",
  basement: null,
  resources: "",
  medicineNote: "",
  existingPlans: "",
  answered: [],
  skipped: [],
  interviewDone: false,
};

/** Empty starting point. "Börja om från början" restores this. */
export const defaultState: AppState = {
  version: 2,
  household: {
    adults: 1,
    children: 0,
    housingType: "lägenhet",
    housingKnown: false,
    pets: false,
    prescriptionMedicine: false,
    privateWell: false,
  },
  profile: emptyProfile,
  consent: { sensitive: false, asked: false },
  customQuests: [],
  dayLocationId: null,
  targetOverrides: {},
  inventory: {},
  householdPlan: PLAN_TEMPLATE,
  plan: emptyPlan,
  okay: emptyOkay,
  phoneBook: {},
  completedQuestIds: [],
  sharedCompetencyIds: [],
  sharedResources: [],
  houseGoals: {},
  dismissedTips: [],
  exercise: { lastDone: null, snoozedUntil: null, everyMonths: 3, planned: null },
};
