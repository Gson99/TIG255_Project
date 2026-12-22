// The scripted interview (without server AI, and when the AI fails): fixed questions in a fixed order, no AI.
// One question at a time, every question can be skipped. Pure functions on AppState.
import type { AgeGroup, AppState, GroupMember, HousingType, PlaceKind } from "../types";
import { newId } from "./profile";

export type QuestionKind = "number" | "text" | "choice" | "yesno" | "place";

export type InterviewQuestion = {
  id: string;
  prompt: string;
  kind: QuestionKind;
  help?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  unit?: string;
  /** Health information: asked only with consent (or before the user has been asked). */
  sensitive?: boolean;
};

export type AnswerValue = string | number | boolean | { kind: PlaceKind; description: string };

const AGE_OPTIONS: { value: AgeGroup; label: string }[] = [
  { value: "barn", label: "Barn" },
  { value: "vuxen", label: "Vuxen" },
  { value: "äldre", label: "Äldre" },
];

const HOUSING_OPTIONS: { value: HousingType; label: string }[] = [
  { value: "lägenhet", label: "Lägenhet" },
  { value: "radhus", label: "Radhus" },
  { value: "villa", label: "Villa" },
];

/** All questions for the current state, in order. Member questions appear once members exist. */
export function getQuestions(state: AppState): InterviewQuestion[] {
  const members = state.profile.members;
  const forEachMember = (make: (m: GroupMember) => InterviewQuestion) => members.map(make);

  return [
    { id: "vuxna", prompt: "Hur många vuxna är ni i hushållet?", kind: "number", min: 1, max: 10 },
    { id: "barn", prompt: "Hur många barn finns i hushållet?", kind: "number", min: 0, max: 10 },
    {
      id: "medlemmar",
      prompt: "Vad heter de i er grupp?",
      help: "Skriv namn, separerade med komma, även ditt eget. Till exempel: Ahmed, Leila, Sami, Noor. Namnen används i planen och på kartan.",
      kind: "text",
      placeholder: "Anna, Erik, morfar",
    },
    ...forEachMember((m) => ({
      id: `alder:${m.id}`,
      prompt: `Vilken åldersgrupp tillhör ${m.name}?`,
      kind: "choice" as const,
      options: AGE_OPTIONS,
    })),
    ...forEachMember((m) => ({
      id: `behov:${m.id}`,
      prompt: `Har ${m.name} särskilda behov?`,
      help: "Till exempel synnedsättning, hörselnedsättning, rörelsehinder. MCF har särskilda råd för dem. Det här är känslig information.",
      kind: "text" as const,
      placeholder: "Skriv kort, eller hoppa över",
      sensitive: true,
    })),
    { id: "husdjur", prompt: "Har ni husdjur?", help: "Husdjur behöver också vatten, enligt MCF.", kind: "yesno" },
    { id: "bostad", prompt: "Vilken typ av bostad bor ni i?", kind: "choice", options: HOUSING_OPTIONS },
    { id: "vaning", prompt: "Vilket våningsplan bor ni på?", kind: "text", placeholder: "Till exempel 3 av 5" },
    { id: "kallare", prompt: "Finns det en källare?", kind: "yesno" },
    { id: "brunn", prompt: "Har ni egen brunn?", kind: "yesno" },
    { id: "lager-vatten", prompt: "Hur många liter dricksvatten har ni hemma?", kind: "number", min: 0, max: 5000, unit: "liter" },
    { id: "lager-mat", prompt: "Hur många dagar räcker er mat som inte behöver kylas?", kind: "number", min: 0, max: 365, unit: "dagar" },
    { id: "lager-kontanter", prompt: "Hur mycket kontanter har ni hemma?", kind: "number", min: 0, max: 1000000, unit: "kr" },
    {
      id: "resurser",
      prompt: "Vilken utrustning har ni hemma?",
      help: "Till exempel radio på batteri, ficklampa, stormkök, sovsäckar.",
      kind: "text",
      placeholder: "Radio, ficklampa, stormkök",
    },
    {
      id: "medicin",
      prompt: "Tar någon i hushållet receptbelagd medicin?",
      help: "MCF råder dig som tar medicin under lång tid att ha hemma för en månad. Det här är känslig information.",
      kind: "yesno",
      sensitive: true,
    },
    {
      id: "medicin-notering",
      prompt: "Vill du lägga till en kort notering om medicinen?",
      help: "Till exempel hur länge förrådet räcker. Skriv inga namn på läkemedel om du inte vill.",
      kind: "text",
      sensitive: true,
    },
    ...forEachMember((m) => ({
      id: `plats:${m.id}`,
      prompt: `Var är ${m.name} oftast på dagen?`,
      help: "Hem, jobb eller skola. Det hjälper oss hitta närmaste skydd där hen är. Ange gärna bara område eller ort.",
      kind: "place" as const,
    })),
    { id: "planer", prompt: "Har ni redan någon plan, till exempel var ni möts?", kind: "text", placeholder: "Skriv kort" },
  ];
}

/** True if the question should be asked given the answers so far. */
export function isApplicable(q: InterviewQuestion, state: AppState): boolean {
  if (q.sensitive && !state.consent.sensitive && state.consent.asked) return false;
  if (q.id === "brunn") return state.household.housingType !== "lägenhet";
  // Floor only matters in a block of flats (persona test 2026-12-17: Lars was asked about the floor of his farmhouse).
  if (q.id === "vaning") return !state.household.housingKnown || state.household.housingType === "lägenhet";
  if (q.id === "medicin-notering") return state.household.prescriptionMedicine && state.consent.sensitive;
  return true;
}

/** The next question that has not been answered or skipped, or null when the interview is finished. */
export function nextQuestion(state: AppState): InterviewQuestion | null {
  const answered = new Set(state.profile.answered);
  return getQuestions(state).find((q) => !answered.has(q.id) && isApplicable(q, state)) ?? null;
}

export function interviewProgress(state: AppState): { done: number; total: number } {
  const applicable = getQuestions(state).filter((q) => isApplicable(q, state));
  const answered = new Set(state.profile.answered);
  return { done: applicable.filter((q) => answered.has(q.id)).length, total: applicable.length };
}

function markAnswered(state: AppState, id: string, skipped: boolean): AppState {
  const profile = {
    ...state.profile,
    answered: state.profile.answered.includes(id) ? state.profile.answered : [...state.profile.answered, id],
    skipped: skipped
      ? state.profile.skipped.includes(id) ? state.profile.skipped : [...state.profile.skipped, id]
      : state.profile.skipped.filter((s) => s !== id),
  };
  const next = { ...state, profile };
  return nextQuestion(next) === null ? { ...next, profile: { ...profile, interviewDone: true } } : next;
}

/** "Anna, Erik och morfar" -> ["Anna", "Erik", "morfar"] */
export function parseNames(text: string): string[] {
  return text
    .split(/[,\n;]|\soch\s/)
    .map((n) => n.trim())
    .filter(Boolean);
}

function withMember(state: AppState, memberId: string, change: (m: GroupMember) => GroupMember): AppState {
  return {
    ...state,
    profile: { ...state.profile, members: state.profile.members.map((m) => (m.id === memberId ? change(m) : m)) },
  };
}

function applyAnswer(state: AppState, id: string, value: AnswerValue): AppState {
  const [base, memberId] = id.split(":");
  const text = typeof value === "string" ? value.trim() : "";
  switch (base) {
    case "vuxna":
      return typeof value === "number" ? { ...state, household: { ...state.household, adults: clamp(value, 1, 10) } } : state;
    case "barn":
      return typeof value === "number" ? { ...state, household: { ...state.household, children: clamp(value, 0, 10) } } : state;
    case "medlemmar": {
      const existing = state.profile.members;
      const added = parseNames(text)
        .filter((n) => !existing.some((m) => m.name.toLowerCase() === n.toLowerCase()))
        .map((name): GroupMember => ({ id: newId(), name, places: [] }));
      return { ...state, profile: { ...state.profile, members: [...existing, ...added] } };
    }
    case "alder":
      return AGE_OPTIONS.some((o) => o.value === value) ? withMember(state, memberId, (m) => ({ ...m, ageGroup: value as AgeGroup })) : state;
    case "behov":
      return text ? withMember(state, memberId, (m) => ({ ...m, specialNeeds: text })) : state;
    case "husdjur":
      return typeof value === "boolean" ? { ...state, household: { ...state.household, pets: value } } : state;
    case "bostad": {
      const type = HOUSING_OPTIONS.find((o) => o.value === value)?.value;
      return type
        ? { ...state, household: { ...state.household, housingType: type, housingKnown: true, privateWell: type === "lägenhet" ? false : state.household.privateWell } }
        : state;
    }
    case "vaning":
      return { ...state, profile: { ...state.profile, floor: text } };
    case "kallare":
      return typeof value === "boolean" ? { ...state, profile: { ...state.profile, basement: value } } : state;
    case "brunn":
      return typeof value === "boolean" ? { ...state, household: { ...state.household, privateWell: value } } : state;
    case "lager-vatten":
    case "lager-mat":
    case "lager-kontanter": {
      if (typeof value !== "number" || Number.isNaN(value)) return state;
      const key = base === "lager-vatten" ? "water" : base === "lager-mat" ? "food" : "cash";
      return { ...state, inventory: { ...state.inventory, [key]: Math.max(0, value) } };
    }
    case "resurser":
      return { ...state, profile: { ...state.profile, resources: text } };
    case "medicin":
      return typeof value === "boolean" ? { ...state, household: { ...state.household, prescriptionMedicine: value } } : state;
    case "medicin-notering":
      return { ...state, profile: { ...state.profile, medicineNote: text } };
    case "plats": {
      if (typeof value !== "object" || !value.description.trim()) return state;
      const place = { kind: value.kind, description: value.description.trim() };
      return withMember(state, memberId, (m) => ({ ...m, places: [place] }));
    }
    case "planer":
      return { ...state, profile: { ...state.profile, existingPlans: text } };
    default:
      return state;
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(n)));
}

/**
 * Stores the answer and marks the question as answered. Sensitive questions are never stored
 * without consent: they are treated as skipped.
 */
export function answerQuestion(state: AppState, id: string, value: AnswerValue): AppState {
  const question = getQuestions(state).find((q) => q.id === id);
  if (!question) return state;
  if (question.sensitive && !state.consent.sensitive) return markAnswered(state, id, true);
  return markAnswered(applyAnswer(state, id, value), id, false);
}

export function skipQuestion(state: AppState, id: string): AppState {
  return markAnswered(state, id, true);
}

const NUMBER_WORDS: Record<string, number> = { en: 1, ett: 1, två: 2, tre: 3, fyra: 4, fem: 5, sex: 6, sju: 7, åtta: 8, nio: 9, tio: 10, tjugo: 20 };
const NUM = "\\d+|en|ett|två|tre|fyra|fem|sex|sju|åtta|nio|tio|tjugo";

function num(word: string): number | null {
  const n = Number(word);
  return Number.isInteger(n) ? n : (NUMBER_WORDS[word.toLowerCase()] ?? null);
}

/**
 * Reads the simplest facts from a free-text answer without AI: number of adults and children and the type of housing.
 * Used when the AI is slow, so the user's first answer is not lost (persona test 2026-12-17). Answers that are not
 * understood change nothing. The questions that were understood are marked answered.
 */
export function readFreeTextAnswer(state: AppState, text: string): { state: AppState; understood: string[] } {
  const t = text.toLowerCase();
  let s = state;
  const understood: string[] = [];
  const kids = /(\d+|en|ett|två|tre|fyra|fem|sex)\s+(barn|söner|döttrar|ungar)/.exec(t);
  const adultsWord = /(\d+|två|tre|fyra|fem|sex)\s+vuxna/.exec(t);
  let adults: number | null = adultsWord ? num(adultsWord[1]) : null;
  if (adults === null && /(bor|är)\s+(helt\s+)?ensam|bara jag/.test(t)) adults = 1;
  if (adults === null && /(jag|vi) och (min |mitt )?(fru|frun|man|mannen|sambo|sambon|partner|make|maken|maka|makan|flickvän|pojkvän)\b|(min |mitt )?(fru|frun|man|mannen|sambo|sambon|partner|make|maken|maka|makan) och jag/.test(t)) adults = 2;
  if (adults !== null) {
    s = answerQuestion(s, "vuxna", adults);
    understood.push(`${adults} ${adults === 1 ? "vuxen" : "vuxna"}`);
  }
  const k = kids ? num(kids[1]) : /inga barn/.test(t) ? 0 : null;
  if (k !== null) {
    s = answerQuestion(s, "barn", k);
    understood.push(`${k} barn`);
  }
  const housing = /lägenhet/.test(t) ? "lägenhet" : /radhus/.test(t) ? "radhus" : /villa|eget hus|en gård|på en gård|hus på landet/.test(t) ? "villa" : null;
  if (housing) {
    s = answerQuestion(s, "bostad", housing);
    understood.push(housing === "villa" ? "villa eller eget hus" : housing);
  }
  const pets = /inga (hus)?djur|inga husdjur/.test(t) ? false : /\b(hund|hundar|katt|katter|kanin|kaniner|husdjur|marsvin)\b/.test(t) ? true : null;
  if (pets !== null) {
    s = answerQuestion(s, "husdjur", pets);
    understood.push(pets ? "husdjur" : "inga husdjur");
  }
  if (/egen brunn/.test(t)) {
    s = answerQuestion(s, "brunn", true);
    understood.push("egen brunn");
  }
  const water = new RegExp(`(?<![a-zåäö0-9])(${NUM})\\s*(liter|l)(?![a-zåäö])`).exec(t);
  const litres = water ? num(water[1]) : null;
  if (litres !== null && /vatten|flask|dunk/.test(t)) {
    s = answerQuestion(s, "lager-vatten", litres);
    understood.push(`${litres} liter vatten`);
  }
  // "mat för 2–3 dagar" saves the lower number, "mat för en vecka" 7 days.
  const food = new RegExp(`mat[a-zåäö ]{0,25}?(?<![a-zåäö0-9])(${NUM})(?:\\s*[–-]\\s*(?:${NUM}))?\\s*(dagar|dag|veckor|vecka)\\b`).exec(t);
  const foodDays = food ? num(food[1]) : null;
  if (foodDays !== null) {
    const days = /vecka|veckor/.test(food![2]) ? foodDays * 7 : foodDays;
    s = answerQuestion(s, "lager-mat", days);
    understood.push(`mat för ${days} dagar`);
  }
  const cash = /(\d[\d\s]*)\s*(kr|kronor|spänn)(?![a-zåäö])/.exec(t);
  if (cash && /kontant|sedlar|cash|hemma/.test(t)) {
    const kr = Number(cash[1].replace(/\s/g, ""));
    s = answerQuestion(s, "lager-kontanter", kr);
    understood.push(`${kr} kr i kontanter`);
  }
  const basement = /(ingen |inte (någon |en )?|saknar )källare/.test(t) ? false : /källare/.test(t) ? true : null;
  if (basement !== null) {
    s = answerQuestion(s, "kallare", basement);
    understood.push(basement ? "källare" : "ingen källare");
  }
  return { state: s, understood };
}

/** Ends the interview early. The questions that remain are listed as missing. */
export function finishInterview(state: AppState): AppState {
  return { ...state, profile: { ...state.profile, interviewDone: true } };
}

/** Starts over with the questions (keeps all saved answers). */
export function restartInterview(state: AppState): AppState {
  return { ...state, profile: { ...state.profile, answered: [], skipped: [], interviewDone: false } };
}
