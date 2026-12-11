// Shared types for state, static data and derived values.

export type LatLng = [number, number];

// ---------- Persisted state (spec 4.1) ----------

export type HousingType = "lägenhet" | "radhus" | "villa";
export type TargetId = "water" | "food" | "cash" | "medicine";
export type TargetSource = "mcf" | "ai" | "user";

export type Household = {
  adults: number;
  children: number;
  housingType: HousingType;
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

export type AppState = {
  version: 1;
  household: Household;
  dayLocationId: string | null;
  targetOverrides: Partial<Record<TargetId, TargetOverride>>;
  inventory: Partial<Record<TargetId, number>>;
  householdPlan: string;
  completedQuestIds: string[];
  sharedCompetencyIds: string[];
  sharedResources: UserResource[];
};

// ---------- Static data ----------

export type Place = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  description?: string;
};

/** A map feature that appears only when a (collective) quest is completed. */
export type UnlockableFeature = Place & {
  layer: LayerId;
  unlockedByQuest: string;
};

export type PlacesData = {
  home: Place;
  area: { id: string; name: string; polygon: LatLng[] };
  shelters: Place[];
  dayLocations: Place[];
  unlockables: UnlockableFeature[];
};

export type Competency = { id: string; name: string; sourceType: "mcf" | "nara" };

export type CommunityMember = {
  id: string;
  displayName: string; // first name or apartment number only
  preparationsDone: number;
  competencyIds: string[];
  resources: UserResource[];
};

export type CommunityData = {
  id: string;
  name: string;
  description: string;
  competencyMarker: LatLng;
  locations: Place[];
  members: CommunityMember[];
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
  | "competency";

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
  /** "ai" = answered by Ollama, "simulated" = rule-based guide. */
  origin?: "ai" | "simulated";
  sources?: KnowledgeEntry[];
  note?: string;
};
