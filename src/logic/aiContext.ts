// Builds a compact Swedish text summary of the user's situation for the AI (spec 9.2).
// Also picks relevant MCF entries by keyword/category – no vector search.
import { CATEGORIES, quests } from "../data/quests";
import { competencies } from "../data/community";
import { knowledge, knowledgeById, sourceLabel } from "../data/knowledge";
import type { AppState, KnowledgeEntry } from "../types";
import { getActiveTarget, getBaseTarget, housingText, TARGET_IDS, TARGET_LABELS } from "./targets";
import { getHouseholdProgress } from "./progress";
import { getRecommendedQuests } from "./recommend";
import { getAllResources, getCommunityProgress } from "./community";
import { analyzeGroupShelters, groupPlaces, nearestText, placeTitle } from "./groupShelters";
import { getLatestShelterSnapshot } from "./shelterClient";

const MAX_ENTRIES = 4;
const SOURCE_TEXT = { mcf: "MCF-grundvärde", ai: "AI-förslag som användaren godkänt", user: "eget värde" };

export function normalize(text: string): string {
  return text.toLowerCase().replace(/[?!.,:;]/g, " ");
}

/** MCF entries whose keywords appear in the question, plus entries for the recommended quests' categories. */
export function pickKnowledge(state: AppState, question: string, max = MAX_ENTRIES): KnowledgeEntry[] {
  const q = normalize(question);
  const scored = knowledge
    .map((k) => ({ k, score: k.keywords.filter((w) => q.includes(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.k);

  const picked: KnowledgeEntry[] = [...scored];
  // Questions about priorities etc. get the entries for the recommended categories.
  for (const quest of getRecommendedQuests(state)) {
    const entry = knowledge.find((k) => k.categories.includes(quest.category));
    if (entry) picked.push(entry);
  }
  if (picked.length === 0) picked.push(knowledgeById("mcf-grunder")!);

  return [...new Map(picked.map((k) => [k.id, k])).values()].slice(0, max);
}

export function buildContext(state: AppState, entries: KnowledgeEntry[]): string {
  const h = state.household;
  // Health information (medicine) is only included with consent (spec 9).
  const consent = state.consent.sensitive;
  const lines: string[] = [];

  lines.push(
    `HUSHÅLL: ${h.adults} vuxna, ${h.children} barn, ${housingText(h)}, husdjur: ${h.pets ? "ja" : "nej"}, ` +
      `${consent ? `receptbelagd medicin: ${h.prescriptionMedicine ? "ja" : "nej"}` : "receptbelagd medicin: inget samtycke, uppgiften används inte"}${h.privateWell ? ", egen brunn" : ""}.`,
  );

  lines.push("MÅL OCH FÖRRÅD:");
  for (const id of TARGET_IDS) {
    const base = getBaseTarget(state, id);
    const active = getActiveTarget(state, id);
    if (!base || !active || (id === "medicine" && !consent)) continue;
    const have = state.inventory[id];
    lines.push(
      `- ${TARGET_LABELS[id]}: mål ${active.value} ${base.unit} (${SOURCE_TEXT[active.source]}; MCF-grundvärde ${base.value} ${base.unit}). ` +
        `Har: ${have === undefined ? "inte angivet" : `${have} ${base.unit}`}.`,
    );
  }

  const progress = getHouseholdProgress(state);
  lines.push(
    `FRAMSTEG PER KATEGORI: ${CATEGORIES.map((c) => {
      const p = progress.byCategory[c];
      return `${c} ${Math.round((p.done / p.total) * 100)} %`;
    }).join(", ")}.`,
  );

  const done = quests.filter((q) => state.completedQuestIds.includes(q.id));
  const left = quests.filter((q) => !state.completedQuestIds.includes(q.id));
  lines.push(`KLARA UPPDRAG: ${done.length ? done.map((q) => q.title).join("; ") : "inga ännu"}.`);
  lines.push(`UPPDRAG SOM ÅTERSTÅR (exakta titlar): ${left.map((q) => q.title).join("; ")}.`);
  lines.push(
    `REKOMMENDERADE NÄSTA UPPDRAG: ${getRecommendedQuests(state)
      .map((q, i) => `${i + 1}. ${q.title} (${q.category})`)
      .join(" ")}`,
  );

  // Only real shelters from MCF, and only if they have been fetched for the group's places.
  const real = getLatestShelterSnapshot(state);
  const infos = real ? analyzeGroupShelters(groupPlaces(state), real.shelters) : [];
  lines.push(
    infos.length > 0
      ? `SKYDDSRUM (MCF, fågelvägen): ${infos.map((i) => `${placeTitle(i.place)}: ${nearestText(i)}`).join("; ")}.`
      : "SKYDDSRUM: inga uppgifter. Ange inga skyddsrum eller avstånd; hänvisa till kartan i appen.",
  );

  const cp = getCommunityProgress(state);
  const resources = getAllResources(state).map((r) => r.name);
  const comp = competencies
    .filter((c) => cp.competencies[c.id] > 0)
    .map((c) => `${c.name} ${cp.competencies[c.id]}`)
    .join(", ");
  lines.push(
    `GEMENSKAP: Gemensamma uppdrag klara: ${cp.collectiveDone} av ${cp.collectiveTotal}. ` +
      `Det användaren delar: resurser: ${resources.join(", ") || "inga"}; kompetenser: ${comp || "inga"}.`,
  );

  lines.push("MCF-INFORMATION (officiella råd, använd bara detta för myndighetsråd):");
  for (const k of entries) lines.push(`[${sourceLabel(k)}] ${k.summary}`);

  return lines.join("\n");
}

export const SYSTEM_PROMPT = `Du är guiden i appen Nära, som hjälper hushåll och grannar i Sverige att förbereda sig för kriser.
Regler:
- Svara kort, vänligt och på svenska. Högst cirka 120 ord.
- Använd bara MCF-informationen i kontexten för officiella råd. Hitta inte på egna myndighetsrekommendationer.
- Rekommendera bara uppdrag som finns i listan, med exakt titel.
- Använd hushållets mål och siffror från kontexten. Om du föreslår en annan mängd, säg att det är ett förslag som användaren kan ändra.
- Säg tydligt när du är osäker och hänvisa till mcf.se eller krisinformation.se.
- Lova aldrig en plats i ett skyddsrum. Du tillhör inget särskilt skyddsrum, man går till det närmaste.
- Var lugn och uppmuntrande, aldrig skrämmande.`;
