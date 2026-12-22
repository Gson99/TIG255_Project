// "Vem kan vad?" and "Vem har vad?" (skill vem-kan-vad, spec 4.6 and 7.4). Everything here is pure so it can be tested.
// The rule-based summary is used without server AI and when the AI fails.
// Facts only come from "Från källan" in the knowledge base (MCF: Grannsamarbete, Extra stöd;
// Ready Together: Människor och kunskaper). The division of tasks is the app's own idea.
import { competencies } from "../data/community";
import type { AppState, GroupMember } from "../types";

export type VkvSource = "MCF" | "Ready Together" | "AI-förslag" | "Din grupp";

/** Ready Together is a British source. The app uses a summary, not exact quotes. */
export const RT_NOTE = "Ready Together är en brittisk källa. Appen visar en sammanfattning, inte ordagranna citat.";
export const SHARING_NOTE =
  "Det är frivilligt att dela. Säg Vill inte dela så används och skickas ingenting om personen (MCF, Ready Together). Allt sparas bara på den här enheten.";

/** "Vem har vad?" (Ready Together: elverk, verktyg, förvaringsplats, bil, radioutrustning). */
export const THING_OPTIONS: { id: string; label: string }[] = [
  { id: "elverk", label: "Elverk" },
  { id: "verktyg", label: "Verktyg" },
  { id: "forvaring", label: "Förvaringsplats" },
  { id: "bil", label: "Bil" },
  { id: "radio", label: "Radio" },
];

export function skillLabel(idOrText: string): string {
  return competencies.find((c) => c.id === idOrText)?.name ?? idOrText;
}

export function thingLabel(idOrText: string): string {
  return THING_OPTIONS.find((t) => t.id === idOrText)?.label ?? idOrText;
}

const key = (text: string) => text.trim().toLowerCase();

// ---------- Members ----------

export type ShareChoice = "ja" | "nej" | "fragar";

export function shareChoice(m: GroupMember): ShareChoice {
  return m.share === "ja" ? "ja" : m.share === "nej" ? "nej" : "fragar";
}

/** Older people and people with a special need (the latter only exists with consent) get a daily check (Ready Together). */
export function needsExtraSupport(m: GroupMember): boolean {
  return m.ageGroup === "äldre" || Boolean(m.specialNeeds?.trim());
}

/**
 * Who can be given a task: not a child, has a name, has not said "Vill inte dela", and does not need extra support
 * (persona test 2026-12-17: an 86-year-old should get the daily check, not the water).
 */
function canBeAssigned(m: GroupMember): boolean {
  return m.name.trim() !== "" && m.ageGroup !== "barn" && m.share !== "nej" && !needsExtraSupport(m);
}

function memberSkills(m: GroupMember): string[] {
  return (m.skills ?? []).map(skillLabel);
}

function memberThings(m: GroupMember): string[] {
  return (m.things ?? []).map(thingLabel);
}

export type MemberView = {
  id: string;
  name: string;
  share: ShareChoice;
  /** Empty when the member does not want to share. */
  skills: string[];
  things: string[];
  needsSupport: boolean;
};

// ---------- Summary ----------

export type InventoryItem = { label: string; who: string[]; source: VkvSource };
export type MissingItem = { label: string; source: VkvSource };

export type ScheduleRow = {
  task: string;
  /** Empty = nobody is free for this task yet. */
  assignee: string;
  /** Takes over when the assignee needs a break. null = nobody else. */
  reserve: string | null;
  when: string;
  source: VkvSource;
  why: string;
  /** Set for the daily check: the person who is checked on. */
  checkOn?: string;
};

export type VemKanVadSummary = {
  members: MemberView[];
  /** True when nobody has filled in anything (then "missing" would only be noise). */
  noData: boolean;
  haveSkills: InventoryItem[];
  missingSkills: MissingItem[];
  haveThings: InventoryItem[];
  missingThings: MissingItem[];
  schedule: ScheduleRow[];
  dailyCheck: { needers: string[]; text: string; source: VkvSource };
  /** Who might be missing in the group (Ready Together). */
  reminders: { text: string; source: VkvSource }[];
  /** Members who said "Vill inte dela". Nothing about them is used. */
  notSharing: string[];
  /** MCF's three questions with the answers the app can give. */
  questions: { question: string; answer: string; source: VkvSource }[];
};

type TaskDef = { task: string; skills: string[]; things: string[]; source: VkvSource; why: string };

const WHY_RT = "Ready Together (sammanfattning): dela upp uppgifter i ett schema, så att ingen blir utbränd.";
const WHY_OWN = "MCF nämner den här kunskapen (Grannsamarbete). Att göra den till en uppgift i ett schema är ett förslag från Nära.";

/** In order of importance. The first three are tasks Ready Together mentions, the rest the app's own idea. */
const TASKS: TaskDef[] = [
  { task: "Kolla hur alla mår", skills: ["barn-sjuka", "forsta-hjalpen"], things: [], source: "Ready Together", why: WHY_RT },
  { task: "Ordna vatten", skills: ["vatten-avlopp"], things: [], source: "AI-förslag", why: WHY_OWN },
  {
    task: "Hålla koll på information från en pålitlig källa",
    skills: ["erfarenhet-kris"],
    things: ["radio"],
    source: "Ready Together",
    why: `${WHY_RT} Källan nämner en pålitlig informationskälla vid strömavbrott.`,
  },
  { task: "Ordna el och ljus", skills: ["el"], things: ["elverk"], source: "AI-förslag", why: WHY_OWN },
  { task: "Ordna mat och matlagning", skills: ["matlagning"], things: [], source: "AI-förslag", why: WHY_OWN },
  { task: "Brandskydd och lås", skills: ["brandskydd", "las"], things: [], source: "AI-förslag", why: WHY_OWN },
  { task: "Rapportera skador till gruppen", skills: ["korkort"], things: ["bil", "verktyg"], source: "Ready Together", why: WHY_RT },
];

/** Nobody gets more than this many tasks, so that nobody burns out. The rest are shown as "ingen ledig ännu". */
export const MAX_TASKS_PER_PERSON = 3;
export const FIXED_TIME = "Varje dag vid en fast tid";
const ROTATE = "Turas om med reserven";

const SKILL_SOURCE = (id: string): VkvSource => (competencies.find((c) => c.id === id)?.sourceType === "mcf" ? "MCF" : "Ready Together");

function buildInventory(
  members: GroupMember[],
  pick: (m: GroupMember) => string[],
  reference: { label: string; source: VkvSource }[],
): { have: InventoryItem[]; missing: MissingItem[] } {
  const byKey = new Map<string, InventoryItem>();
  for (const r of reference) byKey.set(key(r.label), { label: r.label, who: [], source: r.source });
  for (const m of members) {
    for (const label of pick(m)) {
      const k = key(label);
      const item = byKey.get(k) ?? { label, who: [], source: "Din grupp" as VkvSource };
      if (!item.who.includes(m.name)) item.who.push(m.name);
      byKey.set(k, item);
    }
  }
  const all = [...byKey.values()];
  return {
    have: all.filter((i) => i.who.length > 0),
    missing: all.filter((i) => i.who.length === 0).map(({ label, source }) => ({ label, source })),
  };
}

function matches(m: GroupMember, def: TaskDef): boolean {
  const skills = (m.skills ?? []).map(key);
  const things = (m.things ?? []).map(key);
  return def.skills.some((s) => skills.includes(s) || skills.includes(key(skillLabel(s)))) || def.things.some((t) => things.includes(t) || things.includes(key(thingLabel(t))));
}

/**
 * A task schedule that spreads the work evenly: each task goes to someone with the lowest number of tasks so far
 * (someone with a fitting skill if there are several), nobody gets more than MAX_TASKS_PER_PERSON, and every task
 * has a reserve who can take over. The daily check on people who need extra support comes first.
 */
function buildSchedule(members: GroupMember[]): ScheduleRow[] {
  const people = members.filter(canBeAssigned);
  if (people.length === 0) return [];
  const load = new Map(people.map((p) => [p.id, 0]));
  const assigned: { def: TaskDef | null; person: GroupMember | null; checkOn?: GroupMember }[] = [];

  const choose = (candidates: GroupMember[], def: TaskDef | null): GroupMember | null => {
    const open = candidates.filter((p) => (load.get(p.id) ?? 0) < MAX_TASKS_PER_PERSON);
    if (open.length === 0) return null;
    const lowest = Math.min(...open.map((p) => load.get(p.id) ?? 0));
    const least = open.filter((p) => (load.get(p.id) ?? 0) === lowest);
    return (def && least.find((p) => matches(p, def))) || least[0];
  };
  const give = (person: GroupMember | null) => {
    if (person) load.set(person.id, (load.get(person.id) ?? 0) + 1);
  };

  for (const needer of members.filter((m) => needsExtraSupport(m) && m.name.trim() && m.share !== "nej")) {
    const person = choose(people.filter((p) => p.id !== needer.id), null);
    give(person);
    assigned.push({ def: null, person, checkOn: needer });
  }
  for (const def of TASKS) {
    const person = choose(people, def);
    give(person);
    assigned.push({ def, person });
  }

  return assigned.map(({ def, person, checkOn }) => {
    const others = people.filter((p) => p.id !== person?.id && p.id !== checkOn?.id);
    const lowest = others.length ? Math.min(...others.map((p) => load.get(p.id) ?? 0)) : 0;
    const reserve = person ? (others.filter((p) => (load.get(p.id) ?? 0) === lowest).find((p) => def && matches(p, def)) ?? others.find((p) => (load.get(p.id) ?? 0) === lowest) ?? null) : null;
    const base = {
      assignee: person?.name.trim() ?? "",
      reserve: reserve?.name.trim() ?? null,
    };
    if (checkOn) {
      return {
        ...base,
        task: `Daglig koll hos ${checkOn.name.trim()}`,
        when: FIXED_TIME,
        source: "Ready Together" as VkvSource,
        why: `Ready Together (sammanfattning): gör en daglig koll vid en fast tid för personer med särskilda behov, till exempel äldre eller sjuka. ${RT_NOTE}`,
        checkOn: checkOn.name.trim(),
      };
    }
    const d = def as TaskDef;
    const why = person && matches(person, d) ? `${d.why} ${person.name.trim()} har angett en passande kunskap eller sak.` : d.why;
    return { ...base, task: d.task, when: base.reserve ? ROTATE : "Ni bestämmer tid", source: d.source, why };
  });
}

const REMINDERS: { text: string; source: VkvSource }[] = [
  {
    text: "Unga: de har nyttiga perspektiv och kunskaper, till exempel att sprida information på nätet. Är de med i gruppen?",
    source: "Ready Together",
  },
  {
    text: "Personer med funktionsnedsättning: de kan se brister i tillgänglighet som andra missar. Är de med i gruppen?",
    source: "Ready Together",
  },
  { text: "De som bor här tillfälligt, till exempel säsongsarbetare. Känner de till gruppen?", source: "Ready Together" },
];

export function summarizeVemKanVad(state: AppState): VemKanVadSummary {
  const members = state.profile.members.filter((m) => m.name.trim());
  const counted = members.filter((m) => m.share !== "nej");
  const skillRef = competencies.map((c) => ({ label: c.name, source: SKILL_SOURCE(c.id) }));
  const thingRef = THING_OPTIONS.map((t) => ({ label: t.label, source: "Ready Together" as VkvSource }));
  const skills = buildInventory(counted, memberSkills, skillRef);
  const things = buildInventory(counted, memberThings, thingRef);
  const views: MemberView[] = members.map((m) => ({
    id: m.id,
    name: m.name.trim(),
    share: shareChoice(m),
    skills: m.share === "nej" ? [] : memberSkills(m),
    things: m.share === "nej" ? [] : memberThings(m),
    needsSupport: needsExtraSupport(m),
  }));
  const schedule = buildSchedule(members);
  const needers = counted.filter(needsExtraSupport).map((m) => m.name.trim());
  const noData = views.every((v) => v.skills.length === 0 && v.things.length === 0);
  const notSharing = members.filter((m) => m.share === "nej").map((m) => m.name.trim());

  const dailyText =
    needers.length === 0
      ? "Ingen i gruppen är markerad som äldre eller med särskilda behov. Ready Together föreslår en daglig koll vid en fast tid för personer som behöver extra stöd. MCF (Extra stöd, exempel för rörelsehindrade): grannar ska veta att du kan behöva hjälp, ha varandras kontaktuppgifter och flera ska veta var din krislåda finns."
      : `${needers.join(", ")} kan behöva extra stöd. Ready Together föreslår en daglig koll vid en fast tid. MCF (Extra stöd, exempel för rörelsehindrade): grannar ska veta att du kan behöva hjälp, ha varandras kontaktuppgifter och flera ska veta var din krislåda finns.`;

  return {
    members: views,
    noData,
    haveSkills: skills.have,
    missingSkills: skills.missing,
    haveThings: things.have,
    missingThings: things.missing,
    schedule,
    dailyCheck: { needers, text: dailyText, source: "Ready Together" },
    reminders: REMINDERS,
    notSharing,
    questions: [
      {
        question: "Vilka bor här?",
        answer: members.length > 0 ? members.map((m) => m.name.trim()).join(", ") : "Ingen är tillagd än.",
        source: "MCF",
      },
      {
        question: "Vad kan var och en?",
        answer:
          members.length === 0
            ? "Lägg till personer först."
            : views
                .map((v) => `${v.name}: ${v.share === "nej" ? "vill inte dela" : [...v.skills, ...v.things].join(", ") || "inget angivet än"}`)
                .join(". "),
        source: "MCF",
      },
      {
        question: "Hur kan vi hjälpas åt?",
        answer: schedule.length > 0 ? "Se förslaget på uppgiftsfördelning nedan." : "Lägg till vuxna i gruppen som vill dela, så kan appen föreslå en fördelning.",
        source: "MCF",
      },
    ],
  };
}

// ---------- To the plan (uppdatera_plan) ----------

/** The schedule as a change to the plan ("Vem gör vad" and "Vem hör av sig till vem"). Same format as uppdatera_plan. */
export function vemKanVadPlanPatch(rows: Pick<ScheduleRow, "task" | "assignee" | "when" | "checkOn">[]): Record<string, unknown> {
  const ansvar = rows.filter((r) => r.assignee.trim() && !r.checkOn).map((r) => ({ person: r.assignee, uppgift: r.task }));
  const kontaktschema = rows.filter((r) => r.assignee.trim() && r.checkOn).map((r) => ({ vem: r.assignee, kontaktar: r.checkOn as string, nar: r.when }));
  return { ansvar, kontaktschema };
}

// ---------- AI (task "vem-kan-vad") ----------

/**
 * What is sent as input to the AI. Only members who said "ja" bring their skills and things. Members who have not
 * decided are sent by name only with empty lists. Members who said "nej" are not sent at all.
 */
export function toAiVemKanVad(state: AppState): { medlemmar: { namn: string; kan: string[]; har: string[]; delar_uppgifter: "ja" | "nej" | "frågar" }[] } {
  return {
    medlemmar: state.profile.members
      .filter((m) => m.name.trim() && m.share !== "nej")
      .map((m) => ({
        namn: m.name.trim(),
        kan: m.share === "ja" ? memberSkills(m) : [],
        har: m.share === "ja" ? memberThings(m) : [],
        delar_uppgifter: m.share === "ja" ? "ja" : m.share === "nej" ? "nej" : "frågar",
      })),
  };
}

export type AiVemKanVad = {
  members: { name: string; skills: string[]; things: string[]; shares: "ja" | "nej" | "frågar" }[];
  gaps: string[];
  schedule: { task: string; assignee: string; when: string }[];
  missingInGroup: string[];
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === "string";
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);

/** Checks the AI's answer against the "vem-kan-vad" schema. Returns null if something is missing or has the wrong type. */
export function parseAiVemKanVad(data: unknown): AiVemKanVad | null {
  if (!isRecord(data) || !Array.isArray(data.medlemmar) || !isStrings(data.luckor) || !Array.isArray(data.schema) || !isStrings(data.saknas_i_gruppen)) return null;
  const members: AiVemKanVad["members"] = [];
  for (const m of data.medlemmar) {
    if (!isRecord(m) || !isString(m.namn) || !isStrings(m.kan) || !isStrings(m.har)) return null;
    if (m.delar_uppgifter !== "ja" && m.delar_uppgifter !== "nej" && m.delar_uppgifter !== "frågar") return null;
    members.push({ name: m.namn, skills: m.kan, things: m.har, shares: m.delar_uppgifter });
  }
  const schedule: AiVemKanVad["schedule"] = [];
  for (const s of data.schema) {
    if (!isRecord(s) || !isString(s.uppgift) || !isString(s.ansvarig) || !isString(s.nar)) return null;
    schedule.push({ task: s.uppgift, assignee: s.ansvarig, when: s.nar });
  }
  return { members, gaps: data.luckor, schedule, missingInGroup: data.saknas_i_gruppen };
}

/**
 * Safety net: whatever the AI returns, nothing is shown about a member who has not said "ja" locally, and the
 * member's sharing choice is the local one.
 */
export function sanitizeAiVemKanVad(ai: AiVemKanVad, state: AppState): AiVemKanVad {
  const local = new Map(state.profile.members.map((m) => [key(m.name), m]));
  // Nobody who said "nej" and no child may be given a task.
  const noTasks = new Set(state.profile.members.filter((m) => m.name.trim() && !canBeAssigned(m)).map((m) => key(m.name)));
  const names = (assignee: string) => assignee.split(/,|;|&|\/|\boch\b|\bsamt\b/i).map(key);
  return {
    ...ai,
    schedule: ai.schedule.map((r) => (key(r.assignee) !== "" && (noTasks.has(key(r.assignee)) || names(r.assignee).some((n) => noTasks.has(n))) ? { ...r, assignee: "" } : r)),
    members: ai.members.map((m) => {
      const mine = local.get(key(m.name));
      const shares = mine ? shareChoice(mine) : "fragar";
      const ok = shares === "ja";
      return { name: m.name, skills: ok ? m.skills : [], things: ok ? m.things : [], shares: shares === "fragar" ? "frågar" : shares };
    }),
  };
}
