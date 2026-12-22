// Home preparedness analysis (skill hemberedskapsanalys). The rule-based version needs no AI and is
// used without server AI AND when the AI fails (marked as the app's own rules). All figures come from config.ts
// (MCF, Riksbanken via MCF, Socialstyrelsen via MCF) – nothing is invented here.
import { TARGETS } from "../config";
import { knowledgeById } from "../data/knowledge";
import type { AppState, Category, TargetId } from "../types";
import { getActiveTarget, getBaseTarget, TARGET_LABELS } from "./targets";

export type GapSource = "MCF" | "Ready Together" | "AI-förslag";

export type Gap = {
  /** Stable id, e.g. "water". Also used in the quest id ("analys-water"). */
  id: string;
  title: string;
  description: string;
  /** 1 = most important. */
  priority: number;
  /** "brist" = known shortage, "okänt" = the user has not said how much they have. */
  status: "brist" | "okänt";
  /** Calculation, one simple step per line. */
  calculation: string[];
  source: GapSource;
  /** Section in the knowledge base, e.g. "Vatten". */
  sourceSection: string;
  sourceUrl?: string;
  action: string;
  category: Category;
  targetId?: TargetId;
};

export type Calculation = { description: string; calculation: string };

export type Analysis = {
  summary: string;
  calculations: Calculation[];
  gaps: Gap[];
  /** "rules" = calculated by the app, "ai" = written by the AI (validated). */
  origin: "rules" | "ai";
};

/** MCF: water shortage is much more serious than food shortage. Other order is the app's own choice. */
const PRIORITY: Record<TargetId, number> = { water: 1, food: 2, medicine: 3, cash: 4 };

const SECTION: Record<TargetId, { section: string; knowledgeId: string }> = {
  water: { section: "Vatten", knowledgeId: "mcf-vatten" },
  food: { section: "Mat", knowledgeId: "mcf-mat" },
  medicine: { section: "Medicin", knowledgeId: "mcf-medicin" },
  cash: { section: "Betalningar och kontanter", knowledgeId: "mcf-betalningar-kontakter" },
};

const CATEGORY: Record<TargetId, Category> = {
  water: "Vatten",
  food: "Mat",
  medicine: "Hälsa och hygien",
  cash: "Ekonomi",
};

export function questIdForGap(gapId: string): string {
  return `analys-${gapId.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}`;
}

const nf = (n: number) => n.toLocaleString("sv-SE");

function personText(adults: number, children: number): string {
  const parts = [`${adults} ${adults === 1 ? "vuxen" : "vuxna"}`];
  if (children > 0) parts.push(`${children} barn`);
  return parts.join(" + ");
}

/** Calculation steps for one target. The first lines show where the goal comes from. */
function calculationSteps(state: AppState, id: TargetId): string[] {
  const { adults, children } = state.household;
  const people = adults + children;
  const steps: string[] = [];
  switch (id) {
    case "water": {
      const t = TARGETS.water;
      steps.push(
        `Personer: ${personText(adults, children)} = ${people} ${people === 1 ? "person" : "personer"}. MCF anger 3–5 liter per vuxen och dygn. Appen räknar varje barn som en person.`,
        `Liter per dygn: ${people} ${people === 1 ? "person" : "personer"} × ${t.litersPerPersonPerDayMin} liter = ${nf(people * t.litersPerPersonPerDayMin)} liter (vi räknar med lägsta värdet).`,
        `Sju dygn: ${nf(people * t.litersPerPersonPerDayMin)} liter × ${t.days} dygn = ${nf(people * t.litersPerPersonPerDayMin * t.days)} liter.`,
      );
      if (state.household.pets) steps.push("Husdjur behöver också vatten (MCF). Lägg till extra till dem.");
      break;
    }
    case "food":
      steps.push(`MCF: ha mat för minst en vecka. En vecka är ${TARGETS.food.baseDays} dagar.`);
      break;
    case "cash":
      steps.push(
        `Kontanter: ${adults} ${adults === 1 ? "vuxen" : "vuxna"} × ${nf(TARGETS.cash.perAdult)} kr = ${nf(adults * TARGETS.cash.perAdult)} kr.`,
        "Riksbanken (via MCF) rekommenderar 1 000 kr per vuxen. Det ska räcka till en veckas livsnödvändiga inköp.",
      );
      break;
    case "medicine":
      steps.push(
        `Socialstyrelsen (via MCF): ha receptbelagd medicin hemma för en månad. Appen räknar en månad som ${TARGETS.medicine.baseDays} dagar.`,
      );
      break;
  }
  return steps;
}

function gapFor(state: AppState, id: TargetId): Gap | null {
  const base = getBaseTarget(state, id);
  const active = getActiveTarget(state, id);
  if (!base || !active) return null;
  const have = state.inventory[id];
  if (have !== undefined && have >= active.value) return null;

  const steps = calculationSteps(state, id);
  if (active.source !== "mcf") {
    steps.push(
      `Ni har ändrat målet till ${nf(active.value)} ${base.unit} (${active.source === "ai" ? "AI-förslag som ni godkänt" : "eget värde"}). MCF:s grundvärde är ${nf(base.value)} ${base.unit}.`,
    );
  }
  const label = TARGET_LABELS[id].toLowerCase();
  const unknown = have === undefined;
  if (unknown) {
    steps.push(`Ni har inte angett hur mycket ni har. Räkna ert förråd och fyll i det.`);
  } else {
    steps.push(`Ni har ${nf(have)} ${base.unit}. Det saknas ${nf(active.value)} − ${nf(have)} = ${nf(active.value - have)} ${base.unit}.`);
  }

  const { section, knowledgeId } = SECTION[id];
  const goalText = `${nf(active.value)} ${base.unit}`;
  return {
    id,
    // "ert/er" would need the right gender per word ("er mat", "era kontanter"), so the titles avoid it.
    title: unknown ? `Hur mycket ${label} har ni?` : `För lite ${label}`,
    description: unknown
      ? `Målet är ${goalText}. Ni har inte angett vad ni har, så vi vet inte om det räcker.`
      : `Målet är ${goalText}. Ni har ${nf(have)} ${base.unit}, och ${nf(active.value - have)} ${base.unit} saknas.`,
    priority: PRIORITY[id],
    status: unknown ? "okänt" : "brist",
    calculation: steps,
    source: "MCF",
    sourceSection: section,
    sourceUrl: knowledgeById(knowledgeId)?.sourceUrl,
    action: unknown
      ? `Räkna hur mycket ${label} ni har och skriv in det under fliken Hushåll, i kortet ${TARGET_LABELS[id]}.`
      : `Skaffa ${nf(active.value - have)} ${base.unit} till${id === "food" || id === "medicine" ? ` (${label} som räcker så länge)` : ""}.`,
    category: CATEGORY[id],
    targetId: id,
  };
}

function wellGap(state: AppState): Gap | null {
  if (!state.household.privateWell || state.household.housingType === "lägenhet") return null;
  const entry = knowledgeById("mcf-vatten");
  return {
    id: "brunn",
    title: "Plan för vatten ur egen brunn utan el",
    description: "Om strömmen går kan vattenpumpar sluta fungera. MCF råder den som har egen brunn att planera hur man får upp vatten utan el.",
    priority: 1.5,
    status: "okänt",
    calculation: ["MCF: har du egen brunn, gör en plan för hur du får upp vatten utan el, till exempel med hink, handpump eller reservelverk."],
    source: "MCF",
    sourceSection: "Vatten",
    sourceUrl: entry?.sourceUrl,
    action: "Skriv ner hur ni får upp vatten utan el och var ni har utrustningen.",
    category: "Vatten",
  };
}

const TARGET_ORDER: TargetId[] = ["water", "food", "medicine", "cash"];

/** Rule-based analysis. Gaps are ordered by importance (water before food, MCF). */
export function analyzeRules(state: AppState): Analysis {
  const gaps = [...TARGET_ORDER.map((id) => gapFor(state, id)), wellGap(state)]
    .filter((g): g is Gap => g !== null)
    .sort((a, b) => a.priority - b.priority);

  const calculations: Calculation[] = TARGET_ORDER.flatMap((id) => {
    const base = getBaseTarget(state, id);
    const active = getActiveTarget(state, id);
    if (!base || !active) return [];
    return [{ description: `${TARGET_LABELS[id]} (${base.sourceLabel})`, calculation: calculationSteps(state, id).join("\n") }];
  });

  const open = gaps.filter((g) => !isQuestDone(state, g));
  const summary =
    gaps.length === 0
      ? "Ni har nått MCF:s grundmål för vatten, mat, kontanter och medicin. Bra jobbat. Gå gärna igenom uppdragen för resten av checklistan."
      : `Vi hittade ${gaps.length} ${gaps.length === 1 ? "sak" : "saker"} att ta tag i. Viktigast först: ${open[0]?.title ?? gaps[0].title}. MCF säger att brist på vatten är mycket allvarligare än brist på mat.`;

  return { summary, calculations, gaps, origin: "rules" };
}

/** True if the quest made from this gap is marked Klar. */
export function isQuestDone(state: AppState, gap: Gap): boolean {
  return state.completedQuestIds.includes(questIdForGap(gap.id));
}

/** The most important gaps that are not already handled (for the start page). */
export function topGaps(state: AppState, limit = 3): Gap[] {
  return analyzeRules(state)
    .gaps.filter((g) => !isQuestDone(state, g))
    .slice(0, limit);
}

// ---------- the AI's answer (task "analys") ----------

const SOURCES: GapSource[] = ["MCF", "Ready Together", "AI-förslag"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks the AI's answer against the expected fields (server/schemas.ts "analys") and turns it into an Analysis.
 * Returns null if anything is missing or has the wrong type – the caller then uses the rule-based analysis.
 */
export function parseAiAnalysis(data: unknown): Analysis | null {
  if (!isRecord(data) || typeof data.sammanfattning !== "string" || !Array.isArray(data.berakningar) || !Array.isArray(data.brister)) {
    return null;
  }
  const calculations: Calculation[] = [];
  for (const b of data.berakningar) {
    if (!isRecord(b) || typeof b.beskrivning !== "string" || typeof b.utrakning !== "string") return null;
    calculations.push({ description: b.beskrivning, calculation: b.utrakning });
  }
  const gaps: Gap[] = [];
  for (const b of data.brister) {
    if (
      !isRecord(b) ||
      typeof b.id !== "string" || !b.id.trim() ||
      typeof b.rubrik !== "string" || !b.rubrik.trim() ||
      typeof b.beskrivning !== "string" ||
      typeof b.prioritet !== "number" || !Number.isFinite(b.prioritet) ||
      !SOURCES.includes(b.kalla as GapSource) ||
      typeof b.kalla_avsnitt !== "string" ||
      typeof b.atgard !== "string"
    ) {
      return null;
    }
    const id = b.id.trim();
    const known = (Object.entries(SECTION) as [TargetId, { section: string }][]).find(([, v]) => v.section === b.kalla_avsnitt);
    gaps.push({
      id,
      title: b.rubrik.trim(),
      description: b.beskrivning,
      priority: b.prioritet,
      status: "brist",
      calculation: [],
      source: b.kalla as GapSource,
      sourceSection: b.kalla_avsnitt,
      action: b.atgard,
      category: known ? CATEGORY[known[0]] : "Kunskap och planering",
      ...(known ? { targetId: known[0] } : {}),
    });
  }
  gaps.sort((a, b) => a.priority - b.priority);
  return { summary: data.sammanfattning, calculations, gaps, origin: "ai" };
}
