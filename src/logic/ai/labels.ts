// Source labels: parsing of [MCF] etc. in answer text, and formatting of source lists.
import { sourceLabel } from "../../data/knowledge";
import type { KnowledgeEntry } from "../../types";
import type { AiSource, BackendSource } from "./types";

export const LABEL_NAMES = ["MCF", "Ready Together", "Din grupp", "AI-förslag"] as const;
export type LabelName = (typeof LABEL_NAMES)[number];

export type TextSegment = { type: "text"; text: string } | { type: "label"; label: LabelName };

const LABEL_PATTERN = /\[(MCF|Ready Together|Din grupp|AI-förslag)\]/g;

/** Splits text into plain text and label segments, e.g. "Ha vatten [MCF]." */
export function parseLabels(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(LABEL_PATTERN)) {
    const start = m.index ?? 0;
    if (start > last) segments.push({ type: "text", text: text.slice(last, start) });
    segments.push({ type: "label", label: m[1] as LabelName });
    last = start + m[0].length;
  }
  if (last < text.length) segments.push({ type: "text", text: text.slice(last) });
  return segments;
}

export function knowledgeToSource(k: KnowledgeEntry): AiSource {
  return { label: sourceLabel(k), url: k.sourceUrl };
}

/** "MCF · Vatten" or "Ready Together (sammanfattning, brittisk källa) · Grannar". */
export function backendSourceToSource(s: BackendSource): AiSource {
  const name = s.source === "Ready Together" ? "Ready Together (sammanfattning, brittisk källa)" : s.source;
  const url = s.path && /^https?:\/\//.test(s.path) ? s.path : undefined;
  return { label: `${name} · ${s.section}`, url };
}

/** Removes duplicates (same label). */
export function uniqueSources(sources: AiSource[]): AiSource[] {
  return [...new Map(sources.map((s) => [s.label, s])).values()];
}
