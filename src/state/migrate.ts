// Turns saved data (any older version, or garbage) into a valid AppState. Pure, so it can be tested.
import { findActivity } from "../logic/calendar";
import { EXERCISE_INTERVALS } from "../logic/exerciseReminder";
import { HOUSE_DAYS } from "../logic/house";
import { cleanPlan } from "../logic/plan";
import type { AppState, Consent, CustomQuest, ExerciseState, GroupMember, HouseGoals, OkayStatus, PhoneEntry, Profile } from "../types";
import { defaultState, emptyOkay, emptyProfile } from "./defaultState";

export const CURRENT_VERSION = 2;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function cleanMember(value: unknown): GroupMember | null {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.name !== "string") return null;
  const ageGroup = value.ageGroup === "barn" || value.ageGroup === "vuxen" || value.ageGroup === "äldre" ? value.ageGroup : undefined;
  const places = Array.isArray(value.places)
    ? value.places.flatMap((p) =>
        isRecord(p) && ["hem", "jobb", "skola", "annat"].includes(p.kind as string) && typeof p.description === "string"
          ? [
              {
                kind: p.kind as "hem" | "jobb" | "skola" | "annat",
                description: p.description,
                ...(typeof p.lat === "number" && typeof p.lng === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lng)
                  ? { lat: p.lat, lng: p.lng }
                  : {}),
              },
            ]
          : [],
      )
    : [];
  const skills = strings(value.skills);
  const things = strings(value.things);
  return {
    id: value.id,
    name: value.name,
    ...(ageGroup ? { ageGroup } : {}),
    ...(value.livesElsewhere === true ? { livesElsewhere: true as const } : {}),
    ...(typeof value.specialNeeds === "string" && value.specialNeeds ? { specialNeeds: value.specialNeeds } : {}),
    places,
    ...(skills.length > 0 ? { skills } : {}),
    ...(things.length > 0 ? { things } : {}),
    ...(value.share === "ja" || value.share === "nej" ? { share: value.share } : {}),
  };
}

function cleanProfile(value: unknown): Profile {
  if (!isRecord(value)) return emptyProfile;
  return {
    members: Array.isArray(value.members) ? value.members.flatMap((m) => cleanMember(m) ?? []) : [],
    floor: typeof value.floor === "string" ? value.floor : "",
    basement: typeof value.basement === "boolean" ? value.basement : null,
    resources: typeof value.resources === "string" ? value.resources : "",
    medicineNote: typeof value.medicineNote === "string" ? value.medicineNote : "",
    existingPlans: typeof value.existingPlans === "string" ? value.existingPlans : "",
    answered: strings(value.answered),
    skipped: strings(value.skipped),
    interviewDone: value.interviewDone === true,
  };
}

function cleanConsent(value: unknown): Consent {
  if (!isRecord(value)) return defaultState.consent;
  return { sensitive: value.sensitive === true, asked: value.asked === true };
}

const CATEGORIES = ["Vatten", "Mat", "Värme", "Energi", "Kommunikation", "Hälsa och hygien", "Ekonomi", "Kunskap och planering"];

function cleanQuests(value: unknown): CustomQuest[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((q) => {
    if (!isRecord(q) || typeof q.id !== "string" || typeof q.title !== "string") return [];
    const source = q.source === "MCF" || q.source === "Ready Together" ? q.source : "AI-förslag";
    return [
      {
        id: q.id,
        title: q.title,
        description: typeof q.description === "string" ? q.description : "",
        why: typeof q.why === "string" ? q.why : "",
        category: CATEGORIES.includes(q.category as string) ? (q.category as CustomQuest["category"]) : "Kunskap och planering",
        source,
        origin: q.origin === "rules" ? "rules" : "ai",
        linkedGap: typeof q.linkedGap === "string" ? q.linkedGap : "",
        ...(typeof q.sourceSection === "string" ? { sourceSection: q.sourceSection } : {}),
        ...(["water", "food", "cash", "medicine"].includes(q.targetId as string) ? { targetId: q.targetId as CustomQuest["targetId"] } : {}),
        ...(["meeting", "backup", "shelter"].includes(q.mapPlace as string) ? { mapPlace: q.mapPlace as CustomQuest["mapPlace"] } : {}),
      },
    ];
  });
}

function cleanOkay(value: unknown): OkayStatus {
  if (!isRecord(value)) return emptyOkay;
  const members: Record<string, string> = {};
  if (isRecord(value.members)) {
    for (const [id, at] of Object.entries(value.members)) if (typeof at === "string") members[id] = at;
  }
  return { me: typeof value.me === "string" ? value.me : null, members };
}

function cleanPhoneBook(value: unknown): Record<string, PhoneEntry> {
  const book: Record<string, PhoneEntry> = {};
  if (!isRecord(value)) return book;
  for (const [id, e] of Object.entries(value)) {
    if (isRecord(e)) book[id] = { name: typeof e.name === "string" ? e.name : "", phone: typeof e.phone === "string" ? e.phone : "" };
  }
  return book;
}

function cleanHouseGoals(value: unknown): HouseGoals {
  if (!isRecord(value)) return {};
  const valid = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= HOUSE_DAYS;
  return { ...(valid(value.water) ? { water: value.water } : {}), ...(valid(value.food) ? { food: value.food } : {}) };
}

/** A real calendar date on the form "ÅÅÅÅ-MM-DD". */
function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

function isDateTime(value: unknown): value is string {
  return typeof value === "string" && /^.{10}T([01]\d|2[0-3]):[0-5]\d$/.test(value) && isDate(value.slice(0, 10));
}

function cleanExercise(value: unknown): ExerciseState {
  if (!isRecord(value)) return defaultState.exercise;
  const interval = EXERCISE_INTERVALS.find((i) => i.months === value.everyMonths);
  const planned = value.planned;
  return {
    lastDone: isDate(value.lastDone) ? value.lastDone : null,
    snoozedUntil: isDate(value.snoozedUntil) ? value.snoozedUntil : null,
    everyMonths: interval ? interval.months : defaultState.exercise.everyMonths,
    planned:
      isRecord(planned) && typeof planned.activity === "string" && findActivity(planned.activity) && isDateTime(planned.at)
        ? { activity: planned.activity, at: planned.at }
        : null,
  };
}

/**
 * Version 1 (before the profile existed) and version 2 are accepted. Anything else gives the default state.
 * Version 2 data saved before the group plan existed gets an empty plan; the old free-text plan is kept.
 */
export function migrateState(raw: unknown): AppState {
  if (!isRecord(raw) || (raw.version !== 1 && raw.version !== 2)) return defaultState;
  const consent = raw.version === 2 ? cleanConsent(raw.consent) : defaultState.consent;
  const state: AppState = {
    ...defaultState,
    ...(raw as Partial<AppState>),
    version: CURRENT_VERSION,
    household: { ...defaultState.household, ...(isRecord(raw.household) ? raw.household : {}) },
    profile: raw.version === 2 ? cleanProfile(raw.profile) : emptyProfile,
    consent,
    customQuests: raw.version === 2 ? cleanQuests(raw.customQuests) : [],
    householdPlan: typeof raw.householdPlan === "string" ? raw.householdPlan : defaultState.householdPlan,
    plan: cleanPlan(raw.plan),
    okay: cleanOkay(raw.okay),
    phoneBook: cleanPhoneBook(raw.phoneBook),
    houseGoals: cleanHouseGoals(raw.houseGoals),
    dismissedTips: strings(raw.dismissedTips),
    exercise: cleanExercise(raw.exercise),
  };
  // Saved before housingKnown existed: only "lägenhet" was ambiguous (it was the default), unless the interview asked.
  if (!isRecord(raw.household) || typeof raw.household.housingKnown !== "boolean") {
    state.household = {
      ...state.household,
      housingKnown: state.household.housingType !== "lägenhet" || state.profile.answered.includes("bostad"),
    };
  }
  // Without consent no sensitive data can exist (same as revokeConsent, but `asked` is left alone so the user is asked).
  if (!consent.sensitive) {
    const inventory = { ...state.inventory };
    delete inventory.medicine;
    const targetOverrides = { ...state.targetOverrides };
    delete targetOverrides.medicine;
    state.inventory = inventory;
    state.targetOverrides = targetOverrides;
    state.household = { ...state.household, prescriptionMedicine: false };
    state.profile = {
      ...state.profile,
      medicineNote: "",
      members: state.profile.members.map(({ specialNeeds: _unused, ...m }) => m),
    };
  }
  return state;
}
