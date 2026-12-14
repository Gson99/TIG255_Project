// Quests that are created at run time (from the analysis or from an AI proposal) and saved in state.
import type { Category, CustomQuest, MapPlaceKind, Quest, TargetId } from "../types";
import { questIdForGap, type Gap } from "./analysis";
import { planGapQuestId, type PlanGap } from "./plan";

const GAP_QUEST: Record<string, { title: string; category: Category; targetId?: TargetId }> = {
  water: { title: "Fyll på vattenförrådet", category: "Vatten", targetId: "water" },
  food: { title: "Fyll på matförrådet", category: "Mat", targetId: "food" },
  cash: { title: "Ta ut kontanter till hemberedskapen", category: "Ekonomi", targetId: "cash" },
  medicine: { title: "Ha medicin för en månad hemma", category: "Hälsa och hygien", targetId: "medicine" },
  brunn: { title: "Planera vatten ur brunnen utan el", category: "Vatten" },
};

function slug(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
}

/** A quest from a gap in the analysis ("Gör till uppgift"). Same gap always gives the same id. */
export function questFromGap(gap: Gap, origin: "rules" | "ai"): CustomQuest {
  const known = origin === "rules" ? GAP_QUEST[gap.id] : undefined;
  return {
    id: questIdForGap(gap.id),
    title: known?.title ?? gap.title,
    description: gap.action || gap.description,
    why: gap.description,
    category: known?.category ?? gap.category,
    source: gap.source,
    origin,
    linkedGap: gap.id,
    sourceSection: gap.sourceSection || undefined,
    targetId: known?.targetId ?? gap.targetId,
  };
}

const SOURCES = ["MCF", "Ready Together", "AI-förslag"] as const;

/** Which place on the map a quest is about, judged from the linked gap (or title). Empty = no place. */
export function mapPlaceFor(linked: string, title = ""): MapPlaceKind | undefined {
  const t = `${linked} ${title}`.toLowerCase();
  if (/reserv/.test(t) || t.includes("plan-backup")) return "backup";
  if (/mötesplats|motesplats|samlingsplats|plan-meeting/.test(t)) return "meeting";
  if (/skyddsrum|närmaste skydd|narmaste skydd|plan-shelter/.test(t)) return "shelter";
  return undefined;
}

/** A quest from a gap in the group plan ("Gör till uppgift"). Same gap always gives the same id. */
export function questFromPlanGap(gap: PlanGap): CustomQuest {
  const mapPlace = gap.mapPlace;
  return {
    id: planGapQuestId(gap.id),
    title: gap.title,
    description: gap.suggestion,
    why: gap.why,
    category: "Kunskap och planering",
    source: gap.source,
    origin: "rules",
    linkedGap: `plan-${gap.id}`,
    sourceSection: gap.sourceSection,
    ...(mapPlace ? { mapPlace } : {}),
  };
}

/** A quest from a skapa_quest proposal. Returns null if the proposal is incomplete. */
export function questFromProposalInput(input: Record<string, unknown>): CustomQuest | null {
  const { titel, beskrivning, kalla, kopplad_brist: brist } = input;
  if (typeof titel !== "string" || !titel.trim() || typeof beskrivning !== "string") return null;
  const source = SOURCES.find((s) => s === kalla) ?? "AI-förslag";
  const linked = typeof brist === "string" ? brist.trim() : "";
  const known = GAP_QUEST[linked];
  const mapPlace = mapPlaceFor(linked, titel);
  return {
    id: `ai-${slug(linked || titel)}`,
    title: titel.trim(),
    description: beskrivning.trim(),
    why: linked ? `Kopplad till: ${linked}.` : "Förslag från AI-guiden.",
    category: known?.category ?? "Kunskap och planering",
    source,
    origin: "ai",
    linkedGap: linked,
    targetId: known?.targetId,
    ...(mapPlace ? { mapPlace } : {}),
  };
}

/** True if a quest for the same thing already exists (same id, or same linked gap). */
export function questExists(quests: CustomQuest[], quest: CustomQuest): boolean {
  return quests.some((q) => q.id === quest.id || (quest.linkedGap !== "" && q.linkedGap === quest.linkedGap));
}

const MAP_EFFECT: Record<MapPlaceKind, string> = {
  meeting: "Visas på kartan: gruppens mötesplats.",
  backup: "Visas på kartan: gruppens reservmötesplats.",
  shelter: "Visas på kartan: närmaste skyddsrum till ditt hem och din dagtidsplats.",
};

/** Adds a quest unless one with the same id already exists. */
export function addQuestOnce(quests: CustomQuest[], quest: CustomQuest): CustomQuest[] {
  return quests.some((q) => q.id === quest.id) ? quests : [...quests, quest];
}

/** For QuestCard. sourceUrl is empty: generated quests show their own source tags instead of a link. */
export function customQuestToQuest(c: CustomQuest): Quest {
  return {
    id: c.id,
    scope: "individual",
    category: c.category,
    title: c.title,
    description: c.description,
    why: c.why,
    targetId: c.targetId,
    sourceType: c.origin === "rules" && c.source === "MCF" ? "mcf" : "nara",
    sourceTitle: c.sourceSection ?? "",
    sourceUrl: "",
    mapEffect: c.mapPlace ? MAP_EFFECT[c.mapPlace] : undefined,
    generated: { source: c.source, origin: c.origin, linkedGap: c.linkedGap },
  };
}
