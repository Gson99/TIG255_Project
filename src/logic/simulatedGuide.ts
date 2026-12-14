// Rule-based guide used when no AI is connected (spec 9.1).
// Answers come from templates + derived data + mcf-knowledge.json.
import { CATEGORIES, collectiveQuests } from "../data/quests";
import { community, competencies, locationName } from "../data/community";
import { knowledge, knowledgeById } from "../data/knowledge";
import type { AppState, KnowledgeEntry } from "../types";
import { getActiveTarget, getBaseTarget, TARGET_IDS, TARGET_LABELS, formatAmount } from "./targets";
import { getHouseholdProgress } from "./progress";
import { getRecommendedQuests } from "./recommend";
import { getAllResources, getCommunityProgress } from "./community";
import { normalize } from "./aiContext";
import { analyzeGroupShelters, groupPlaces, simulatedShelterAnswer } from "./groupShelters";
import { getLatestShelterSnapshot } from "./shelterClient";

export const SUGGESTED_QUESTIONS = [
  "Vad borde jag prioritera härnäst?",
  "Vad saknar jag i min hemberedskap?",
  "Vad kan vi göra tillsammans i mitt kvarter?",
  "Vilka resurser finns i min gemenskap?",
  "Vad betyder Hesa Fredrik-signalerna?",
];

type Intent = "priority" | "missing" | "together" | "resources" | "signals" | "shelter";

const INTENT_KEYWORDS: Record<Intent, string[]> = {
  priority: ["prioritera", "härnäst", "börja", "viktigast", "nästa", "först"],
  missing: ["saknar", "fattas", "brist", "hemberedskap", "klar", "har jag"],
  together: ["tillsammans", "kvarter", "grann", "gemensam", "förening"],
  resources: ["resurs", "låna", "kompetens", "vem kan", "gemenskap"],
  signals: ["hesa", "fredrik", "signal", "larm", "vma", "siren"],
  shelter: ["skyddsrum", "närmaste skydd", "skydd", "tillhör"],
};

export type GuideAnswer = { text: string; sources: KnowledgeEntry[] };

/** True if a word in the text starts with `word` (so "nästa" does not match inside "förnästa"). */
function startsWord(text: string, word: string): boolean {
  let i = text.indexOf(word);
  while (i !== -1) {
    if (i === 0 || !/[a-zåäö0-9]/.test(text[i - 1])) return true;
    i = text.indexOf(word, i + 1);
  }
  return false;
}

function matchIntent(question: string): Intent | null {
  const q = normalize(question);
  let best: Intent | null = null;
  let bestScore = 0;
  for (const [intent, words] of Object.entries(INTENT_KEYWORDS) as [Intent, string[]][]) {
    const score = words.filter((w) => startsWord(q, w)).length;
    if (score > bestScore) {
      best = intent;
      bestScore = score;
    }
  }
  return best;
}

function entriesForCategories(categories: string[]): KnowledgeEntry[] {
  const found = categories
    .map((c) => knowledge.find((k) => k.categories.includes(c)))
    .filter((k): k is KnowledgeEntry => Boolean(k));
  return [...new Map(found.map((k) => [k.id, k])).values()];
}

function firstSentence(text: string): string {
  const i = text.indexOf(". ");
  return i > 0 ? text.slice(0, i + 1) : text;
}

export function simulatedAnswer(state: AppState, question: string): GuideAnswer {
  const intent = matchIntent(question);

  if (intent === "priority") {
    const recs = getRecommendedQuests(state);
    if (recs.length === 0) return { text: "Du har gjort alla uppdrag. Bra jobbat! Fortsätt gärna att hålla förråden uppdaterade.", sources: [] };
    const lines = recs.map((q, i) => `${i + 1}. ${q.title} (${q.category}) – ${firstSentence(q.why)}`);
    return {
      text: `Utifrån det du har gjort hittills skulle jag börja med:\n${lines.join("\n")}\n\nEtt steg i taget – du hittar uppdragen under Min beredskap och Gemenskap.`,
      sources: entriesForCategories(recs.map((q) => q.category)),
    };
  }

  if (intent === "missing") {
    const progress = getHouseholdProgress(state).byCategory;
    const open = CATEGORIES.filter((c) => progress[c].done < progress[c].total).sort(
      (a, b) => progress[a].done / progress[a].total - progress[b].done / progress[b].total,
    );
    const targetLines = TARGET_IDS.flatMap((id) => {
      const base = getBaseTarget(state, id);
      const active = getActiveTarget(state, id);
      if (!base || !active) return [];
      const have = state.inventory[id] ?? 0;
      if (have >= active.value) return [];
      return [`- ${TARGET_LABELS[id]}: ni har ${formatAmount(have, base.unit)} av ${formatAmount(active.value, base.unit)}.`];
    });
    if (open.length === 0) return { text: "Alla kategorier i din hemberedskap är klara. Bra jobbat!", sources: [] };
    return {
      text:
        `Kategorier som inte är klara ännu: ${open.map((c) => `${c} (${Math.round((progress[c].done / progress[c].total) * 100)} %)`).join(", ")}.` +
        (targetLines.length ? `\n\nJämfört med era mål:\n${targetLines.join("\n")}` : ""),
      sources: entriesForCategories(open.slice(0, 3)),
    };
  }

  if (intent === "together") {
    const left = collectiveQuests.filter((q) => !state.completedQuestIds.includes(q.id));
    const cp = getCommunityProgress(state);
    return {
      text:
        `I ${community.name} är ${cp.collectiveDone} av ${cp.collectiveTotal} gemensamma uppdrag klara.` +
        (left.length ? `\nNästa steg ni kan ta tillsammans:\n${left.slice(0, 3).map((q) => `- ${q.title}`).join("\n")}` : " Ni har gjort alla gemensamma uppdrag!"),
      sources: [knowledgeById("mcf-grannsamarbete")!],
    };
  }

  if (intent === "resources") {
    const byLocation = new Map<string, string[]>();
    for (const r of getAllResources(state)) {
      const name = locationName(r.locationId);
      byLocation.set(name, [...(byLocation.get(name) ?? []), r.name]);
    }
    const cp = getCommunityProgress(state);
    const comp = competencies.filter((c) => cp.competencies[c.id] > 0).map((c) => `${c.name} (${cp.competencies[c.id]})`);
    return {
      text:
        `Delade resurser i ${community.name}:\n${[...byLocation].map(([loc, items]) => `- ${loc}: ${items.join(", ")}`).join("\n")}` +
        `\n\nKompetenser bland grannarna: ${comp.join(", ")}.`,
      sources: [knowledgeById("mcf-grannsamarbete")!],
    };
  }

  if (intent === "shelter") {
    // Real shelter data if the group's places have been chosen on the map and the shelters have been fetched.
    const set = getLatestShelterSnapshot(state);
    const infos = set ? analyzeGroupShelters(groupPlaces(state), set.shelters) : [];
    return { text: simulatedShelterAnswer(infos, set), sources: [knowledgeById("mcf-skyddsrum")!] };
  }

  if (intent === "signals") {
    const k = knowledgeById("mcf-hesa-fredrik")!;
    return { text: k.summary, sources: [k] };
  }

  // No intent: answer from the best-matching MCF entry, if any.
  const q = normalize(question);
  const entry = knowledge
    .map((k) => ({ k, score: k.keywords.filter((w) => q.includes(w)).length }))
    .sort((a, b) => b.score - a.score)[0];
  if (entry && entry.score > 0) return { text: entry.k.summary, sources: [entry.k] };

  return {
    text: `Det kan jag tyvärr inte svara på som simulerad guide. Prova någon av frågorna nedan, eller läs mer på mcf.se och krisinformation.se.`,
    sources: [],
  };
}
