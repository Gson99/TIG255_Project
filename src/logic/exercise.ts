// Crisis exercise (skill krisovning, spec 4.4). Scenarios are built from the profile, places and plan.
// The answer is analysed only by the AI (task "ovning"); there is no rule-based fallback.
// Facts in the texts come from MCF (kunskapsbasen, "Från källan") or from the group's own data.
import { knowledgeById } from "../data/knowledge";
import type { AppState, GroupMember } from "../types";
import type { GapSource } from "./analysis";
import { knowledgeToSource } from "./ai/labels";
import type { AiSource } from "./ai/types";

export type ScenarioId = "flyglarm" | "stromavbrott" | "vatten" | "kort" | "mobilnat" | "sjudagar";

export const SCENARIO_LIST: { id: ScenarioId; title: string; short: string }[] = [
  { id: "flyglarm", title: "Flyglarm en vardag vid lunch", short: "Flyglarmet går. Var är ni, och vad gör var och en?" },
  { id: "stromavbrott", title: "Strömavbrott på vintern", short: "Strömmen går och det blir kallt." },
  { id: "vatten", title: "Inget vatten i kranen", short: "Det kommer inget vatten ur kranen." },
  { id: "kort", title: "Kortbetalning fungerar inte", short: "Kort och bankomater fungerar inte." },
  { id: "mobilnat", title: "Mobilnätet ligger nere", short: "Ingen kan ringa eller skicka meddelanden." },
  { id: "sjudagar", title: "Sju dagar: el, internet och vatten", short: "Elen går, internet fungerar inte och det är inget vatten." },
];

export type Scenario = {
  id: ScenarioId;
  title: string;
  text: string;
  questions: string[];
  sources: AiSource[];
  /** Set when the group has no members in the profile, so the scenario is more general. */
  hint?: string;
  origin: "rules" | "ai";
};

const SOURCE_ENTRY: Record<ScenarioId, string> = {
  flyglarm: "mcf-hesa-fredrik",
  stromavbrott: "mcf-varme",
  vatten: "mcf-vatten",
  kort: "mcf-betalningar-kontakter",
  mobilnat: "mcf-grunder",
  sjudagar: "mcf-sju-dagar",
};

/** MCF's advice for the scenario, to compare the answer with when the AI cannot analyse it. */
export function scenarioFacit(id: ScenarioId): { text: string; source: string; url?: string } | null {
  const entry = knowledgeById(SOURCE_ENTRY[id]);
  return entry ? { text: entry.summary, source: `MCF – ${entry.title}`, url: entry.sourceUrl } : null;
}

function joinNames(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} och ${parts[parts.length - 1]}`;
}

/** Where a member usually is during the day, from the profile. Free text is repeated as written, nothing is added. */
export function memberDayPlace(m: GroupMember): string {
  const p = m.places.find((x) => x.kind !== "hem") ?? m.places[0];
  if (!p) return "på en plats som ni inte har skrivit in";
  const d = p.description.trim();
  switch (p.kind) {
    case "hem":
      return "hemma";
    case "jobb":
      return d ? `på jobbet (${d})` : "på jobbet";
    case "skola":
      return d ? `i skolan (${d})` : "i skolan";
    default:
      return d ? `på platsen "${d}"` : "på en annan plats";
  }
}

function whereEveryoneIs(state: AppState): string {
  const members = state.profile.members.filter((m) => m.name.trim());
  if (members.length === 0) return "Ni är på olika platser.";
  return `${joinNames(members.map((m) => `${m.name.trim()} är ${memberDayPlace(m)}`))}.`;
}

function namesAtHome(state: AppState): string {
  const names = state.profile.members.map((m) => m.name.trim()).filter(Boolean);
  return names.length > 0 ? `${joinNames(names)} är hemma.` : "Ni är hemma.";
}

function peopleText(state: AppState): string {
  const { adults, children } = state.household;
  return `Ni är ${adults + children} ${adults + children === 1 ? "person" : "personer"} (${adults} ${adults === 1 ? "vuxen" : "vuxna"} och ${children} barn).`;
}

/** Builds a scenario from the profile, places and plan. The alarm signal is described as MCF describes it. */
export function buildScenario(id: ScenarioId, state: AppState): Scenario {
  const entry = knowledgeById(SOURCE_ENTRY[id]);
  const sources = entry ? [knowledgeToSource(entry)] : [];
  const title = SCENARIO_LIST.find((s) => s.id === id)?.title ?? "Övning";
  const hasMembers = state.profile.members.some((m) => m.name.trim());
  const hint = hasMembers ? undefined : "Lägg till gruppmedlemmar och deras vanliga platser i profilen, så får övningen era namn och platser.";
  let text: string;
  let question: string;

  switch (id) {
    case "flyglarm":
      text = `Det är lunchtid en vardag. Flyglarmet går: korta signaler i 1 minut. ${whereEveryoneIs(state)}`;
      question = "Vad gör var och en av er? Skriv med era egna ord.";
      break;
    case "stromavbrott":
      text = `Det är mitt i vintern och strömmen går på kvällen. ${namesAtHome(state)} Bostaden blir snabbt kall vid strömavbrott på vintern (MCF).`;
      question = "Vad gör ni de första timmarna? Tänk på värme, ljus och mat.";
      break;
    case "vatten": {
      const have = state.inventory.water;
      text = `Ni vrider på kranen och det kommer inget vatten. ${peopleText(state)} ${
        have === undefined ? "Ni har inte skrivit in hur mycket vatten ni har hemma." : `Ni har skrivit in att ni har ${have} liter vatten hemma.`
      }`;
      question = "Hur klarar ni er första dagen? Hur får ni tag i mer vatten?";
      break;
    }
    case "kort": {
      const cash = state.inventory.cash;
      text = `Kort och bankomater fungerar inte. Ni behöver köpa mat. ${
        cash === undefined ? "Ni har inte skrivit in hur mycket kontanter ni har." : `Ni har skrivit in att ni har ${cash} kr i kontanter.`
      }`;
      question = "Hur betalar ni, och vad gör ni om pengarna inte räcker?";
      break;
    }
    case "mobilnat":
      text = `Mobilnät och internet fungerar inte. Det går inte att ringa eller skicka meddelanden. ${whereEveryoneIs(state)}`;
      question = "Hur får ni veta att alla mår bra? Vad gör var och en?";
      break;
    case "sjudagar":
      text = "Elen går, internet fungerar inte och det kommer inget vatten ur kranen. Så börjar MCF:s övning Sju dagar. " + namesAtHome(state);
      question = "Vad gör ni de första dagarna?";
      break;
  }
  return { id, title, text, questions: [question], sources, hint, origin: "rules" };
}

// ---------- Analysis ----------

export type ExerciseQuest = { title: string; description: string; source: GapSource; linkedGap: string };

/** Same structure as the backend's "ovning" schema. */
export type ExerciseAnalysis = {
  origin: "ai";
  goodPlanned: string[];
  risks: string[];
  missingResources: string[];
  communicationProblems: string[];
  improvements: string[];
  newQuests: ExerciseQuest[];
};

// ---------- the AI's answers (tasks "ovning-scenario" and "ovning") ----------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringList(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((v) => typeof v === "string") ? (value as string[]) : null;
}

/** Checks the AI's scenario against the "ovning-scenario" schema. Returns null if it is wrong. */
export function parseAiScenario(data: unknown, id: ScenarioId, sources: AiSource[]): Scenario | null {
  if (!isRecord(data) || typeof data.rubrik !== "string" || typeof data.scenario !== "string") return null;
  const questions = stringList(data.fragor);
  if (!questions || !data.rubrik.trim() || !data.scenario.trim()) return null;
  return { id, title: data.rubrik.trim(), text: data.scenario.trim(), questions, sources, origin: "ai" };
}

const SOURCES: GapSource[] = ["MCF", "Ready Together", "AI-förslag"];

/** Checks the AI's analysis against the "ovning" schema. Returns null if it is wrong. */
export function parseAiExercise(data: unknown): ExerciseAnalysis | null {
  if (!isRecord(data)) return null;
  const good = stringList(data.bra_planerat);
  const risks = stringList(data.oplanerade_risker);
  const missing = stringList(data.saknade_resurser);
  const comm = stringList(data.kommunikationsproblem);
  const better = stringList(data.forbattringar);
  if (!good || !risks || !missing || !comm || !better || !Array.isArray(data.nya_quests)) return null;
  const newQuests: ExerciseQuest[] = [];
  for (const q of data.nya_quests) {
    if (
      !isRecord(q) ||
      typeof q.titel !== "string" || !q.titel.trim() ||
      typeof q.beskrivning !== "string" ||
      !SOURCES.includes(q.kalla as GapSource) ||
      typeof q.kopplad_brist !== "string"
    ) {
      return null;
    }
    newQuests.push({ title: q.titel.trim(), description: q.beskrivning, source: q.kalla as GapSource, linkedGap: q.kopplad_brist.trim() });
  }
  return { origin: "ai", goodPlanned: good, risks, missingResources: missing, communicationProblems: comm, improvements: better, newQuests };
}

/** An exercise quest in the format questFromProposalInput() reads (same as the skapa_quest tool). */
export function exerciseQuestInput(q: ExerciseQuest): Record<string, unknown> {
  return { titel: q.title, beskrivning: q.description, kalla: q.source, kopplad_brist: q.linkedGap };
}
