// Crisis exercise (skill krisovning, spec 4.4). Scenarios are built from the profile, places and plan.
// The rule-based analysis is SIMPLE KEYWORD MATCHING. It is used in simulated mode and as the fallback when Claude fails.
// Facts in the texts come from MCF (kunskapsbasen, "Från källan") or from the group's own data.
import { knowledgeById } from "../data/knowledge";
import type { AppState, GroupMember } from "../types";
import type { GapSource } from "./analysis";
import { knowledgeToSource } from "./ai/labels";
import type { AiSource } from "./ai/types";
import { planGapQuestId, planGaps } from "./plan";
import { getActiveTarget } from "./targets";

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
  origin: "simulated" | "ai";
};

const SOURCE_ENTRY: Record<ScenarioId, string> = {
  flyglarm: "mcf-hesa-fredrik",
  stromavbrott: "mcf-varme",
  vatten: "mcf-vatten",
  kort: "mcf-betalningar-kontakter",
  mobilnat: "mcf-grunder",
  sjudagar: "mcf-sju-dagar",
};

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
  return { id, title, text, questions: [question], sources, hint, origin: "simulated" };
}

// ---------- Analysis ----------

export type ExerciseQuest = { title: string; description: string; source: GapSource; linkedGap: string };

/** Same structure as the backend's "ovning" schema. */
export type ExerciseAnalysis = {
  origin: "rules" | "ai";
  goodPlanned: string[];
  risks: string[];
  missingResources: string[];
  communicationProblems: string[];
  improvements: string[];
  newQuests: ExerciseQuest[];
};

/** Prefix match at the start of a word (JS \b does not work with å, ä, ö). */
function wordRegex(words: string[], flags = "iu"): RegExp {
  return new RegExp(`(?<![\\p{L}])(?:${words.join("|")})`, flags);
}

// Phrases that mean "I go out to look for or fetch someone". "går till" and "åker till" are left out on purpose:
// they are often used about the shelter.
const SEEK = wordRegex([
  "leta", "söka efter", "söker efter", "hämta", "åker och", "åker hem", "åker dit", "åka och", "åka hem", "åka dit",
  "kör hem", "kör dit", "kör och", "springer hem", "springer dit", "springer och", "går hem", "går och hämta",
  "cyklar hem", "cyklar dit", "tar mig hem", "ta mig hem", "ta mig dit", "ta oss hem",
]);
const SEEK_GLOBAL = new RegExp(SEEK.source, "giu");
const NEG_BEFORE = /(inte|aldrig|ej|slipper|utan att)\s+(?:\p{L}+\s+){0,2}$/iu;
const NEG_AFTER = /^\p{L}*\s+(?:inte|aldrig|ej)(?![\p{L}])/iu;
const SHELTER = wordRegex(["skyddsrum", "källare", "skydd", "tunnel", "tunnelbana", "rum utan fönster", "skyddat"]);
const OKAY = wordRegex(["okej", "ok\\b", "mår bra", "hör av", "ge besked", "säga till", "meddela"]);
const WATER = wordRegex(["vatten", "dunk", "flaska", "flaskor", "dricka", "koka"]);
const HEAT = wordRegex(["filt", "sovsäck", "ull", "kläder", "ett rum", "samma rum", "värme"]);
const FLAME_AT_NIGHT = /(kamin|levande ljus|ljus|stearin)[^.]*(natt|sover|sova|sovande)|(natt|sover|sova)[^.]*(kamin|levande ljus|stearin)/iu;
const COOKING_INDOORS = /(stormkök|campingkök|grill|gasol)[^.]*(inne|inomhus|i lägenheten|i köket)/iu;
const CASH = wordRegex(["kontant", "swish", "pin", "offline", "pengar", "sedlar"]);
const PAPER = wordRegex(["papper", "lista", "telefonnummer", "fast tid", "klockan", "radio", "p4", "grann", "mötesplats", "samlas"]);
const PHONE_ONLY = wordRegex(["ringer", "ringa", "sms", "messenger", "chatt", "whatsapp", "mejlar", "mailar"]);

export const ASSUMPTION_NOTE = "Enkel nyckelordsmatchning – ingen AI har läst ditt svar.";

/** Equipment from MCF's checklist that matters for a scenario, with words to look for in the profile's equipment text. */
const EQUIPMENT: Partial<Record<ScenarioId, { label: string; words: RegExp }[]>> = {
  stromavbrott: [
    { label: "ficklampa eller pannlampa", words: wordRegex(["ficklampa", "pannlampa"]) },
    { label: "radio på batteri, vev eller solcell", words: wordRegex(["radio"]) },
    { label: "stormkök, campingkök eller grill", words: wordRegex(["stormkök", "campingkök", "grill", "gasol"]) },
    { label: "sovsäck, filtar eller varma kläder", words: wordRegex(["sovsäck", "filt", "ull", "kläder"]) },
    { label: "laddade powerbanks", words: wordRegex(["powerbank"]) },
  ],
  sjudagar: [
    { label: "ficklampa eller pannlampa", words: wordRegex(["ficklampa", "pannlampa"]) },
    { label: "radio på batteri, vev eller solcell", words: wordRegex(["radio"]) },
    { label: "stormkök, campingkök eller grill", words: wordRegex(["stormkök", "campingkök", "grill", "gasol"]) },
  ],
  mobilnat: [{ label: "radio på batteri, vev eller solcell", words: wordRegex(["radio"]) }],
  flyglarm: [
    { label: "ficklampa", words: wordRegex(["ficklampa"]) },
    { label: "radio på batteri, vev eller solcell", words: wordRegex(["radio"]) },
  ],
};

/** "inte hämta", "utan att leta" (before) and "letar inte" (after) mean that nobody goes. */
function isNegated(text: string, index: number, length: number): boolean {
  return NEG_BEFORE.test(text.slice(Math.max(0, index - 30), index)) || NEG_AFTER.test(text.slice(index + length, index + length + 20));
}

/** True if the text says that someone goes out to look for or fetch others (and not "we do NOT look for each other"). */
export function mentionsGoingOutToSearch(answer: string): boolean {
  for (const m of answer.matchAll(SEEK_GLOBAL)) {
    if (!isNegated(answer, m.index ?? 0, m[0].length)) return true;
  }
  return false;
}

function mentionsNotSearching(answer: string): boolean {
  for (const m of answer.matchAll(SEEK_GLOBAL)) {
    if (isNegated(answer, m.index ?? 0, m[0].length)) return true;
  }
  return false;
}

function pushUnique(list: string[], text: string) {
  if (!list.includes(text)) list.push(text);
}

/**
 * Rule-based analysis of the free-text answer. SIMPLE KEYWORD MATCHING, not understanding.
 * Compares with the plan's gaps and the resources in the profile.
 */
export function analyzeAnswer(scenarioId: ScenarioId, answerText: string, state: AppState): ExerciseAnalysis {
  const answer = answerText.trim();
  const good: string[] = [];
  const risks: string[] = [];
  const missing: string[] = [];
  const comm: string[] = [];
  const better: string[] = [];
  const quests: ExerciseQuest[] = [];
  const addQuest = (q: ExerciseQuest) => {
    if (!quests.some((x) => x.linkedGap === q.linkedGap)) quests.push(q);
  };
  const names = state.profile.members.map((m) => m.name.trim()).filter(Boolean);
  const plan = state.plan;
  const gaps = planGaps(plan, names);
  const gap = (id: string) => gaps.find((g) => g.id === id);

  if (answer.length < 15) {
    better.push("Svaret är mycket kort. Skriv gärna vad var och en gör, i vilken ordning, och var ni är.");
  }

  const goesOut = mentionsGoingOutToSearch(answer);
  const hasShelter = SHELTER.test(answer);
  const alarmLike = scenarioId === "flyglarm" || scenarioId === "mobilnat";

  if (alarmLike && goesOut) {
    risks.push(
      "Någon går ut för att leta efter eller hämta andra. MCF:s råd vid flyglarm är att gå genast till närmaste skydd där du är [MCF]. Det är just det som en överenskommelse i förväg ska minska behovet av [AI-förslag].",
    );
    better.push("Skriv i planen att ni inte letar efter varandra, och bestäm i stället hur ni ger besked till varandra [AI-förslag].");
    const g = gap("agreement");
    addQuest({
      title: g ? "Kom överens: vi letar inte efter varandra" : "Repetera överenskommelsen vid flyglarm",
      description: g
        ? `Välj gruppens överenskommelse för flyglarm i Vår plan. Förslag: "${plan.shelterAgreement || "Vid flyglarm går vi var och en till närmaste skydd. Vi letar inte efter varandra."}"`
        : "Gå igenom överenskommelsen vid flyglarm tillsammans, så att alla minns den.",
      source: "AI-förslag",
      linkedGap: g ? planGapQuestId("agreement") : "plan-repetera-flyglarm",
    });
  }
  if (scenarioId === "flyglarm") {
    if (hasShelter) {
      good.push("Du nämner skydd eller skyddsrum. Det stämmer med MCF:s råd: gå omedelbart till närmaste skyddsrum eller annat skyddande utrymme [MCF].");
    } else {
      risks.push("Svaret nämner inte var någon tar skydd. MCF: gå genast till närmaste skyddsrum, källare eller annan skyddad plats [MCF].");
      better.push("Skriv var var och en tar skydd, till exempel närmaste skyddsrum där hen är just då.");
      addQuest({
        title: "Ta reda på närmaste skyddsrum där ni bor och är dagtid",
        description: "MCF: ta reda på var närmaste skyddsrum finns där du bor och där du är dagtid. Välj dagtidsplats under Min beredskap.",
        source: "MCF",
        linkedGap: "plan-shelter",
      });
    }
    if (!/utan fönster/iu.test(answer) && hasShelter) {
      better.push("MCF: inomhus är bättre än utomhus, helst i ett rum utan fönster [MCF].");
    }
    for (const n of names) {
      if (!answer.toLowerCase().includes(n.toLowerCase())) better.push(`Du nämnde inte ${n}. Vad gör ${n}?`);
    }
  }

  if (mentionsNotSearching(answer)) {
    good.push("Du skriver att ni inte letar efter varandra. Det är ett [AI-förslag] som gruppen kan välja som sin egen överenskommelse.");
  }

  if (alarmLike || scenarioId === "sjudagar") {
    if (OKAY.test(answer)) good.push("Du nämner att ni ger besked till varandra.");
    if (PAPER.test(answer)) good.push("Du nämner en reservväg, till exempel papper, fasta tider, radio eller en mötesplats.");
    if (PHONE_ONLY.test(answer) && !PAPER.test(answer) && (scenarioId === "mobilnat" || scenarioId === "sjudagar")) {
      comm.push("Svaret bygger på att ringa eller skriva, men i övningen fungerar mobilnät och internet inte (MCF: det kan hända i en kris) [MCF].");
    }
    if (!plan.okayHow.trim()) {
      comm.push("Ni har inte bestämt hur ni säger att ni är okej.");
      addQuest({ title: "Bestäm hur ni säger att ni är okej", description: gap("okay")?.suggestion ?? "Skriv i planen hur ni ger besked till varandra.", source: "AI-förslag", linkedGap: planGapQuestId("okay") });
    }
    if (!plan.networkDown.trim()) {
      comm.push("Ni har inte bestämt vad ni gör om mobilnätet inte fungerar.");
      addQuest({ title: "Bestäm vad ni gör om mobilnätet inte fungerar", description: gap("network")?.suggestion ?? "Skriv i planen vad ni gör om mobilnätet inte fungerar.", source: "MCF", linkedGap: planGapQuestId("network") });
    }
    if (plan.contacts.every((c) => !c.who.trim() || !c.contacts.trim())) {
      comm.push("Ni har inte skrivit vem som hör av sig till vem, eller när.");
      addQuest({ title: "Bestäm vem som hör av sig till vem", description: gap("contacts")?.suggestion ?? "Skriv vem som hör av sig till vem, och vid vilka fasta tider.", source: "Ready Together", linkedGap: planGapQuestId("contacts") });
    }
    if (scenarioId === "mobilnat" && !plan.meetingPlace) {
      comm.push("Ni har ingen mötesplats att gå till efteråt.");
      addQuest({ title: "Välj en mötesplats och en reservmötesplats", description: "Välj plats på kartan eller i listan i Vår plan.", source: "AI-förslag", linkedGap: planGapQuestId("meeting") });
    } else if (scenarioId === "mobilnat" && !plan.backupPlace) {
      comm.push("Ni har ingen reservmötesplats.");
      addQuest({ title: "Välj en reservmötesplats", description: gap("backup")?.suggestion ?? "Välj en reservmötesplats.", source: "Ready Together", linkedGap: planGapQuestId("backup") });
    }
  }

  if (scenarioId === "vatten" || scenarioId === "sjudagar") {
    const target = getActiveTarget(state, "water");
    const have = state.inventory.water;
    if (WATER.test(answer)) good.push("Du nämner vatten. MCF: brist på vatten är mycket allvarligare än brist på mat [MCF].");
    if (!WATER.test(answer)) better.push("Skriv hur ni får tag i vatten och hur mycket ni behöver. MCF: 3–5 liter per vuxen och dygn [MCF].");
    if (/(sjö|bäck|snö)/iu.test(answer) && !/koka/iu.test(answer)) {
      risks.push("Vatten från sjö, bäck eller snö ska alltid kokas tills det bubblar kraftigt [MCF].");
    }
    if (target && have === undefined) {
      missing.push(`Ni har inte skrivit in hur mycket vatten ni har. Målet är ${target.value} liter [MCF].`);
      addQuest({ title: "Räkna ert vattenförråd", description: "Räkna hur många liter vatten ni har och skriv in det under Hushållets mål.", source: "MCF", linkedGap: "water" });
    } else if (target && have !== undefined && have < target.value) {
      missing.push(`Ert vattenförråd (${have} liter) är mindre än målet (${target.value} liter) [MCF].`);
      addQuest({ title: "Fyll på vattenförrådet", description: `Skaffa ${target.value - have} liter vatten till.`, source: "MCF", linkedGap: "water" });
    }
  }

  if (scenarioId === "stromavbrott" || scenarioId === "sjudagar") {
    if (HEAT.test(answer)) good.push("Du nämner värme: filtar, kläder eller att vara i ett rum. Det stämmer med MCF:s råd om värme [MCF].");
    else if (scenarioId === "stromavbrott") better.push("Skriv hur ni håller värmen. MCF: välj ett rum, häng filtar för fönstren och klä er i lager [MCF].");
    if (FLAME_AT_NIGHT.test(answer)) risks.push("MCF: använd inte kamin eller levande ljus när du sover [MCF].");
    if (COOKING_INDOORS.test(answer)) {
      risks.push("MCF: laga mat med stormkök, campingkök eller grill helst utomhus, och vädra regelbundet [MCF].");
    }
  }

  if (scenarioId === "kort") {
    const target = getActiveTarget(state, "cash");
    const have = state.inventory.cash;
    if (CASH.test(answer)) good.push("Du nämner kontanter eller andra sätt att betala [MCF].");
    else better.push("Skriv hur ni betalar. MCF: ha flera sätt att betala och kunna er PIN-kod [MCF].");
    if (target && have === undefined) {
      missing.push(`Ni har inte skrivit in hur mycket kontanter ni har. Målet är ${target.value} kr (Riksbanken via MCF) [MCF].`);
      addQuest({ title: "Ta ut kontanter till hemberedskapen", description: "Räkna era kontanter och skriv in dem under Hushållets mål.", source: "MCF", linkedGap: "cash" });
    } else if (target && have !== undefined && have < target.value) {
      missing.push(`Era kontanter (${have} kr) är mindre än målet (${target.value} kr) [MCF].`);
      addQuest({ title: "Ta ut kontanter till hemberedskapen", description: `Skaffa ${target.value - have} kr i kontanter till.`, source: "MCF", linkedGap: "cash" });
    }
  }

  const equipment = EQUIPMENT[scenarioId];
  if (equipment) {
    const have = state.profile.resources;
    if (!have.trim()) {
      missing.push("Ni har inte skrivit in vilken utrustning ni har hemma, så vi kan inte se vad som saknas. Fyll i det i profilen.");
    } else {
      for (const e of equipment) if (!e.words.test(have)) pushUnique(missing, `Ni har inte skrivit in: ${e.label} (MCF:s checklista) [MCF].`);
    }
  }

  if (good.length === 0) good.push("Inget tydligt i svaret kunde kännas igen av den enkla nyckelordsmatchningen. Det betyder inte att inget är bra.");

  return { origin: "rules", goodPlanned: good, risks, missingResources: missing, communicationProblems: comm, improvements: better, newQuests: quests.slice(0, 4) };
}

// ---------- Claude's answers (tasks "ovning-scenario" and "ovning") ----------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringList(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((v) => typeof v === "string") ? (value as string[]) : null;
}

/** Checks Claude's scenario against the "ovning-scenario" schema. Returns null if it is wrong. */
export function parseAiScenario(data: unknown, id: ScenarioId, sources: AiSource[]): Scenario | null {
  if (!isRecord(data) || typeof data.rubrik !== "string" || typeof data.scenario !== "string") return null;
  const questions = stringList(data.fragor);
  if (!questions || !data.rubrik.trim() || !data.scenario.trim()) return null;
  return { id, title: data.rubrik.trim(), text: data.scenario.trim(), questions, sources, origin: "ai" };
}

const SOURCES: GapSource[] = ["MCF", "Ready Together", "AI-förslag"];

/** Checks Claude's analysis against the "ovning" schema. Returns null if it is wrong. */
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
