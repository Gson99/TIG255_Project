// Typed access to mcf-knowledge.json.
import raw from "./mcf-knowledge.json";
import type { KnowledgeEntry } from "../types";

export const knowledge = raw as KnowledgeEntry[];

export function knowledgeById(id: string): KnowledgeEntry | undefined {
  return knowledge.find((k) => k.id === id);
}

/** Display label, e.g. "MCF – Vatten". Krisinformation.se entries are labelled as such. */
export function sourceLabel(k: KnowledgeEntry): string {
  return k.sourceUrl.includes("krisinformation.se") ? `Krisinformation.se – ${k.title}` : `MCF – ${k.title}`;
}
