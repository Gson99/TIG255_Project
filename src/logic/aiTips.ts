// Proactive tips from the AI (task "tips"). The AI gives tips without being asked and asks about information
// that is missing (kategori "fraga"). Nothing is changed until the user acts: a tip can become a task, and an
// answer to a question is saved in the profile. Pure code except the cache in localStorage.
import type { AppState, Category, CustomQuest } from "../types";
import type { AiSource } from "./ai/types";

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
};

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
    origin: "ai",
    linkedGap: tip.id,
    ...(tip.section ? { sourceSection: tip.section } : {}),
    ...(tip.kind === "skydd" || tip.kind === "ta-sig" ? { mapPlace: "shelter" as const } : {}),
  };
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
