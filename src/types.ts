// Shared types for state, static data and derived values.
import type { AiProposal, AiSource } from "./logic/ai/types";

export type LatLng = [number, number];

// ---------- Persisted state (spec 4.1) ----------

export type HousingType = "lägenhet" | "radhus" | "villa";
export type TargetId = "water" | "food" | "cash" | "medicine";
export type TargetSource = "mcf" | "ai" | "user";

export type Household = {
  adults: number;
  children: number;
  housingType: HousingType;
  /** False until the user has chosen the housing type. Until then housingType is only a placeholder and is not sent to the AI. */
  housingKnown: boolean;
  pets: boolean;
  prescriptionMedicine: boolean;
  privateWell: boolean; // only shown for radhus/villa
};

export type TargetOverride = {
  value: number;
  source: "ai" | "user";
  reason?: string;
};

export type ResourceType =
  | "matlagning"
  | "värme"
  | "energi"
  | "vatten"
  | "kommunikation"
  | "sjukvård"
  | "verktyg"
  | "övrigt";

export type UserResource = {
  id: string;
  name: string;
  type: ResourceType;
  locationId: string;
};

export type AgeGroup = "barn" | "vuxen" | "äldre";
export type PlaceKind = "hem" | "jobb" | "skola" | "annat";

/**
 * Where a member usually is during the day (spec 4.1). The description is free text, nothing is verified.
 * lat/lng are optional and only set when the user picks the place on the map. They are address-like:
 * saved on this device only and never sent to the AI (only the distance to the nearest shelter is).
 */
export type MemberPlace = { kind: PlaceKind; description: string; lat?: number; lng?: number };

export type GroupMember = {
  id: string;
  /** Name or role, e.g. "Anna" or "morfar". */
  name: string;
  ageGroup?: AgeGroup;
  /** Part of the group but not of the household, e.g. a grandparent. Missing = lives in the household. */
  livesElsewhere?: true;
  /** Sensitive (health). Only stored and sent to AI with consent. */
  specialNeeds?: string;
  places: MemberPlace[];
  /** "Vem kan vad?": competency ids from competencies.json, or free text. */
  skills?: string[];
  /** "Vem har vad?": thing ids (see logic/vemKanVad.ts) or free text. */
  things?: string[];
  /** Sharing is voluntary. "nej" = does not want to share (nothing is used or sent). Missing = not decided yet. */
  share?: "ja" | "nej";
};

/** What the interview and profile form collect on top of Household. Every field is optional. */
export type Profile = {
  members: GroupMember[];
  /** Floor level, free text, empty = not given. */
  floor: string;
  /** null = not given. */
  basement: boolean | null;
  /** Equipment and other resources at home, free text. */
  resources: string;
  /** Sensitive (medicine). Only stored and sent to AI with consent. */
  medicineNote: string;
  existingPlans: string;
  /** Interview question ids that have been answered or skipped. */
  answered: string[];
  /** Interview question ids the user skipped (listed as "saknas" for the AI). */
  skipped: string[];
  interviewDone: boolean;
};

/** Consent for sensitive information (health, special needs, medicine). Spec section 9. */
export type Consent = {
  sensitive: boolean;
  /** The user has been asked at least once (so the interview does not nag after a "no"). */
  asked: boolean;
};

/** A quest created from the analysis or accepted from an AI proposal. */
export type CustomQuest = {
  id: string;
  title: string;
  description: string;
  why: string;
  category: Category;
  source: "MCF" | "Ready Together" | "AI-förslag";
  /** "rules" = from the app's rule-based analysis of MCF figures, "ai" = written by the AI. */
  origin: "rules" | "ai";
  /** Id (or heading) of the gap this quest belongs to. Empty = none. */
  linkedGap: string;
  sourceSection?: string;
  targetId?: TargetId;
  /** The quest concerns a place that is shown on the map (meeting place, backup meeting place, shelter). */
  mapPlace?: MapPlaceKind;
};

export type MapPlaceKind = "meeting" | "backup" | "shelter";

// ---------- Group plan (spec 4.3) ----------

/** A chosen place: from the known places (placeId), from a click on the map (lat/lng) or just a name. */
export type PlanPlace = { name: string; placeId?: string; lat?: number; lng?: number };

/** Who contacts whom, and when (fixed times). */
export type PlanContact = { who: string; contacts: string; when: string };

export type PlanResponsibility = { person: string; task: string };

export type GroupPlan = {
  /** The group's own agreement for flyglarm. Empty = not chosen. An [AI-förslag] until the group picks it. */
  shelterAgreement: string;
  /** How we say "jag är okej". */
  okayHow: string;
  /** What we do if the mobile network does not work. */
  networkDown: string;
  contacts: PlanContact[];
  meetingPlace: PlanPlace | null;
  backupPlace: PlanPlace | null;
  /** What we do if the meeting place cannot be reached. */
  ifMeetingUnreachable: string;
  responsibilities: PlanResponsibility[];
  /** Where important papers are kept. */
  papersLocation: string;
};

/** "Jag är okej" status (spec 7.2). Kept for old saved data; the app no longer shows it. */
export type OkayStatus = { me: string | null; members: Record<string, string> };

/** Phone numbers the group fills in for the printed plan. Stored on this device only, never sent to AI. */
export type PhoneEntry = { name: string; phone: string };

export type HouseGoals = { water?: number; food?: number };

/** How often the house reminds about an exercise. 0 = never. */
export type ExerciseInterval = 0 | 1 | 3 | 6;

/** An exercise put in the calendar. `at` is local time, "ÅÅÅÅ-MM-DDTHH:mm". */
export type PlannedExercise = { activity: string; at: string };

export type ExerciseState = {
  /** Local date, "ÅÅÅÅ-MM-DD". */
  lastDone: string | null;
  /** Local date. No reminder before that day. */
  snoozedUntil: string | null;
  everyMonths: ExerciseInterval;
  planned: PlannedExercise | null;
};

export type AppState = {
  version: 2;
  household: Household;
  profile: Profile;
  consent: Consent;
  customQuests: CustomQuest[];
  dayLocationId: string | null;
  targetOverrides: Partial<Record<TargetId, TargetOverride>>;
  inventory: Partial<Record<TargetId, number>>;
  /** Free-text notes from before the structured plan existed. Kept as "Egna anteckningar". */
  householdPlan: string;
  plan: GroupPlan;
  okay: OkayStatus;
  phoneBook: Record<string, PhoneEntry>;
  completedQuestIds: string[];
  sharedCompetencyIds: string[];
  sharedResources: UserResource[];
  /** Next purchases picked from the house: how many days (1–7) the water or food should last. The amount is always calculated. */
  houseGoals: HouseGoals;
  /** Ids of proactive tips the user dismissed ("Inte nu"). Saved on this device only. */
  dismissedTips: string[];
  exercise: ExerciseState;
};

// ---------- Static data ----------

export type Competency = { id: string; name: string; sourceType: "mcf" | "nara" };

/** Shared community data. Only generic place names to choose from; no members (there are no made-up neighbours). */
export type CommunityData = {
  id: string;
  name: string;
  description: string;
  locations: { id: string; name: string }[];
};

export type Category =
  | "Vatten"
  | "Mat"
  | "Värme"
  | "Energi"
  | "Kommunikation"
  | "Hälsa och hygien"
  | "Ekonomi"
  | "Kunskap och planering";

/** A hint shown on a quest card only when the household matches. */
export type QuestHint = {
  when: "pets" | "privateWell" | "children" | "prescriptionMedicine";
  text: string;
  url?: string;
};

/** Special UI a quest card can offer. */
export type QuestAction = "dayLocation" | "print" | "plan" | "competencies";

export type Quest = {
  id: string;
  scope: "individual" | "collective";
  category: Category | "Tillsammans";
  title: string;
  description: string;
  why: string;
  targetId?: TargetId;
  sourceType: "mcf" | "nara";
  sourceTitle: string;
  sourceUrl: string;
  mapEffect?: string;
  action?: QuestAction;
  externalUrl?: string;
  externalLabel?: string;
  hints?: QuestHint[];
  /** Set for quests that were generated (analysis or AI) and are stored in state. */
  generated?: {
    source: CustomQuest["source"];
    origin: CustomQuest["origin"];
    linkedGap: string;
  };
};

// ---------- Derived values ----------

export type BaseTarget = {
  value: number;
  unit: string;
  min: number;
  max: number;
  sourceLabel: string;
};

export type ActiveTarget = {
  value: number;
  source: TargetSource;
  reason?: string;
};

/** Map layers that can be toggled with filter chips. */
export type LayerId =
  | "shelters"
  | "myPlaces"
  | "gathering"
  | "storage"
  | "resources"
  | "competencies"
  | "activities";

export type MarkerKind =
  | "shelter"
  | "home"
  | "dayLocation"
  | "gathering"
  | "storage"
  | "activity"
  | "resource"
  | "competency"
  | "meeting"
  | "backup";

/** A marker on the map, always derived from state + static data. */
export type MapFeature = {
  id: string;
  layer: LayerId;
  kind: MarkerKind;
  lat: number;
  lng: number;
  title: string;
  popup: string;
  isPrivate?: boolean;
  highlighted?: boolean;
  /** Extra line for highlighted shelters, e.g. "Närmast ditt hem". */
  note?: string;
  /** Household progress 0–1, shown as a ring on the home marker. */
  progress?: number;
  /** Small number on the marker, e.g. number of resources at a spot. */
  badge?: number;
  /** Extra popup lines, e.g. a list of resources. */
  lines?: string[];
};

// ---------- Guide / AI ----------

export type KnowledgeEntry = {
  id: string;
  title: string;
  keywords: string[];
  categories: string[];
  summary: string;
  sourceUrl: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** "ai" = answered by a language model, "rules" = the app's own answer (MCF texts, no AI), "error" = the AI could not answer. */
  origin?: "ai" | "rules" | "error";
  sources?: AiSource[];
  note?: string;
  /** The model refused; the text is the server's message. */
  refusal?: boolean;
  /** Proposals from the AI that the user can approve or reject. */
  proposals?: ProposalItem[];
};

export type ProposalItem = {
  proposal: AiProposal;
  status: "pending" | "accepted" | "rejected";
};
