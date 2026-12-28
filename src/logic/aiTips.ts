// Proactive tips from the AI (task "tips"). The AI gives tips without being asked and asks about information
// that is missing (kategori "fraga"). Nothing is changed until the user acts: a tip can become a task, and an
// answer to a question is saved in the profile. Pure code except the cache in localStorage.
import type { AppState, Category, CustomQuest, TargetId } from "../types";
import type { AiSource } from "./ai/types";
import { topGaps } from "./analysis";
import { planGaps } from "./plan";
import { isSolo } from "./solo";

export type TipKind = "skydd" | "ta-sig" | "kop" | "plan" | "fraga";
export type TipWhere = "karta" | "beredskap";

export type AiTip = {
  /** Stable for the same title, so that a dismissed tip stays dismissed. */
  id: string;
  kind: TipKind;
  title: string;
  text: string;
  why: string;
  source: "MCF" | "Ready Together" | "AI-förslag";
  section: string;
  /** For questions: where the answer is saved. */
  saveTo: "resurser" | "planer" | null;
  /** "rules" = the app's own tip from MCF figures (shown at once, no AI). Missing = from the AI. */
  origin?: "ai" | "rules";
  /** The supply the tip is about, so the amount can be filled in right in the tip. */
  targetId?: TargetId;
};

/** Where the user acts on a tip: fill in the amount in the tip, or go to the right place in the app. */
export type TipAction =
  | { kind: "inventory"; targetId: TargetId }
  | { kind: "go"; label: string; sub: "oversikt" | "hushall" | "plan" }
  | null;

/** The supply an AI tip is about, read from its words. */
function guessTarget(text: string): TargetId | null {
  const t = text.toLowerCase();
  if (/vatten|dricks/.test(t)) return "water";
  if (/kontant|sedlar/.test(t)) return "cash";
  if (/\bmat\b|livsmedel|konserv|matförråd/.test(t)) return "food";
  return null;
}

/**
 * A button or a field for every tip, so the user can act at once (user feedback 2026-12-28:
 * "there should be a button to where you fill it in, or you should be able to fill it in right there").
 */
export function tipAction(tip: AiTip): TipAction {
  switch (tip.kind) {
    case "fraga":
      return null; // answered in the tip already
    case "kop": {
      const target = tip.targetId ?? guessTarget(`${tip.title} ${tip.text}`);
      return target ? { kind: "inventory", targetId: target } : { kind: "go", label: "Fyll i under Hushåll", sub: "hushall" };
    }
    case "plan":
      return { kind: "go", label: "Öppna planen", sub: "plan" };
    case "ta-sig":
      return { kind: "go", label: "Välj mötesplats i planen", sub: "plan" };
    case "skydd":
      return tip.id === "regel-skydd" ? { kind: "go", label: "Lägg in var ni brukar vara", sub: "oversikt" } : null;
  }
}

export type AiTipsResult = { tips: AiTip[]; sources: AiSource[]; at: string };

const KINDS: TipKind[] = ["skydd", "ta-sig", "kop", "plan", "fraga"];
const SOURCES = ["MCF", "Ready Together", "AI-förslag"] as const;

/** Which view each kind of tip belongs in. */
export const TIP_WHERE: Record<TipKind, TipWhere> = { skydd: "karta", "ta-sig": "karta", kop: "beredskap", plan: "beredskap", fraga: "beredskap" };

export const KIND_LABEL: Record<TipKind, string> = {
  skydd: "Säkra platser",
  "ta-sig": "Ta sig i en kris",
  kop: "Skaffa före en kris",
  plan: "Planera",
  fraga: "Fråga från AI:n",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Simple stable hash (FNV-1a) for ids and cache keys. */
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** Reads the AI's answer. Tips without title or text are skipped. Null if the shape is wrong. */
export function parseAiTips(data: unknown): AiTip[] | null {
  if (!isRecord(data) || !Array.isArray(data.tips)) return null;
  const tips: AiTip[] = [];
  for (const t of data.tips) {
    if (!isRecord(t)) continue;
    const kind = KINDS.find((k) => k === t.kategori);
    const title = str(t.titel);
    const text = str(t.text);
    if (!kind || !title || !text) continue;
    const source = SOURCES.find((s) => s === t.kalla) ?? "AI-förslag";
    const saveTo = kind === "fraga" ? (t.sparas_i === "planer" ? "planer" : "resurser") : null;
    tips.push({ id: `ai-${kind}-${hashText(title.toLowerCase())}`, kind, title, text, why: str(t.varfor), source, section: str(t.kalla_avsnitt), saveTo });
  }
  return tips;
}

export function tipsFor(tips: AiTip[], where: TipWhere, dismissed: string[]): AiTip[] {
  return tips.filter((t) => TIP_WHERE[t.kind] === where && !dismissed.includes(t.id));
}

const CATEGORY: Record<TipKind, Category> = {
  skydd: "Kunskap och planering",
  "ta-sig": "Kunskap och planering",
  kop: "Kunskap och planering",
  plan: "Kunskap och planering",
  fraga: "Kunskap och planering",
};

/** "Gör till uppgift". Marked as AI-generated. */
export function questFromTip(tip: AiTip): CustomQuest {
  return {
    id: `tip-${tip.id}`,
    title: tip.title,
    description: tip.text,
    why: tip.why,
    category: CATEGORY[tip.kind],
    source: tip.source,
    origin: tip.origin === "rules" ? "rules" : "ai",
    linkedGap: tip.id,
    ...(tip.section ? { sourceSection: tip.section } : {}),
    ...(tip.kind === "skydd" || tip.kind === "ta-sig" ? { mapPlace: "shelter" as const } : {}),
  };
}

/**
 * The app's own tips, shown at once without waiting for the AI ("regler först, AI:n förfinar").
 * Built from the analysis (gaps against MCF's targets), the plan check and whether the group's places are known.
 */
export function ruleTips(state: AppState): AiTip[] {
  const rule = (t: Omit<AiTip, "saveTo" | "origin">): AiTip => ({ ...t, saveTo: null, origin: "rules" });
  const tips: AiTip[] = topGaps(state, 2).map((g) =>
    rule({
      id: `regel-${g.id}`,
      kind: "kop",
      title: g.title,
      // The amount is filled in right in the tip, so it does not send the user to Hushåll.
      text: g.status === "okänt" && g.targetId ? "Räkna hur mycket ni har och skriv in det här." : g.action,
      why: [g.description, ...g.calculation].join(" "),
      source: "MCF",
      section: g.sourceSection,
      ...(g.targetId ? { targetId: g.targetId } : {}),
    }),
  );
  const planGap = planGaps(state.plan, state.profile.members.map((m) => m.name), { solo: isSolo(state) })[0];
  if (planGap) {
    tips.push(
      rule({
        id: `regel-plan-${planGap.id}`,
        kind: "plan",
        title: planGap.title,
        text: planGap.suggestion,
        why: `${planGap.description} ${planGap.why}`,
        source: planGap.source === "Ready Together" ? "Ready Together" : planGap.source === "MCF" ? "MCF" : "AI-förslag",
        section: planGap.sourceSection,
      }),
    );
  }
  const placesKnown = state.profile.members.length > 0 && state.profile.members.every((m) => m.places.length > 0);
  tips.push(
    placesKnown
      ? rule({
          id: "regel-skydd-platser",
          kind: "skydd",
          title: "Närmaste skyddsrum där ni är",
          text: "Kartan visar närmaste skyddsrum för varje plats ni har lagt in. Titta på dem tillsammans, så vet alla vart de ska.",
          why: "MCF: ta reda på var närmaste skyddsrum finns både där du bor och där du är på dagen.",
          source: "MCF",
          section: "Skyddsrum",
        })
      : rule({
          id: "regel-skydd",
          kind: "skydd",
          title: "Ta reda på var närmaste skyddsrum är",
          text: "Gå till Min beredskap → Översikt → Redigera profil och lägg in var var och en är på dagen (hem, jobb, skola). Då visar kartan närmaste skyddsrum för varje plats.",
          why: "MCF: du tillhör inget särskilt skyddsrum. Gå till det som är närmast där du är, både hemma och på dagen.",
          source: "MCF",
          section: "Skyddsrum",
        }),
    rule({
      id: "regel-ta-sig",
      kind: "ta-sig",
      title: "Bestäm var ni möts efteråt",
      text:
        state.household.children > 0
          ? "Vid flyglarm går alla till närmaste skydd där de är. Barnen stannar med skolan eller förskolan. Bestäm i förväg var ni möts när faran är över, och vem som hämtar barnen."
          : isSolo(state)
            ? "Vid flyglarm går du till närmaste skydd där du är. Bestäm i förväg med dina närmaste hur ni hör av er och var ni möts när faran är över."
            : "Vid flyglarm går alla till närmaste skydd där de är, i stället för att leta efter varandra. Bestäm i förväg var ni möts när faran är över.",
      why: "MCF: vid flyglarm ska du omedelbart gå till närmaste skyddsrum eller annat skyddat utrymme.",
      source: "MCF",
      section: "Skyddsrum",
    }),
  );
  return tips;
}

/** Saves the answer to an AI question in the profile (resources or plans). Empty answers change nothing. */
export function answerTipQuestion(state: AppState, tip: AiTip, answer: string): AppState {
  const a = answer.trim();
  if (!a) return state;
  const line = `${tip.text} ${a}`;
  const add = (old: string) => (old.trim() ? `${old.trim()}\n${line}` : line);
  const profile = tip.saveTo === "planer" ? { ...state.profile, existingPlans: add(state.profile.existingPlans) } : { ...state.profile, resources: add(state.profile.resources) };
  return { ...state, profile, dismissedTips: state.dismissedTips.includes(tip.id) ? state.dismissedTips : [...state.dismissedTips, tip.id] };
}

export function dismissTip(state: AppState, id: string): AppState {
  return state.dismissedTips.includes(id) ? state : { ...state, dismissedTips: [...state.dismissedTips, id] };
}

export function restoreTips(state: AppState): AppState {
  return state.dismissedTips.length === 0 ? state : { ...state, dismissedTips: [] };
}

// ---------- Cache (the tips are kept until the group's data changes) ----------

export const TIPS_STORAGE_KEY = "nara-ai-tips";

type Cached = { key: string; result: AiTipsResult };

export function loadCachedTips(key: string): AiTipsResult | null {
  try {
    const raw = localStorage.getItem(TIPS_STORAGE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as Cached;
    return c.key === key && Array.isArray(c.result?.tips) ? c.result : null;
  } catch {
    return null;
  }
}

export function saveCachedTips(key: string, result: AiTipsResult): void {
  try {
    localStorage.setItem(TIPS_STORAGE_KEY, JSON.stringify({ key, result } satisfies Cached));
  } catch {
    // storage unavailable: the tips are fetched again next time
  }
}
