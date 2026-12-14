// Home analysis (spec 4.7): rule-based guidance from the form fields, and the parser for Claude's answer (task "bostad").
// It is guidance, not a guarantee. The texts never say that something is "säkert" (safe).
import type { CustomQuest, HousingType } from "../types";

export type Basement = "ja" | "nej" | "vet ej";
export type ActionSource = "MCF" | "Ready Together" | "AI-förslag";

export type HomeForm = {
  housing: HousingType;
  /** Number of floors, free text ("2", "markplan och vind"). */
  floors: string;
  /** Number and direction of windows, free text. */
  windows: string;
  basement: Basement;
};

export type HomeAction = { action: string; source: ActionSource };
export type HomeRoom = { room: string; reason: string };

export type HomeAnalysis = {
  summary: string;
  risks: string[];
  rooms: HomeRoom[];
  actions: HomeAction[];
  notSeen: string[];
  disclaimer: string;
  origin: "ai" | "simulated";
};

export const HOME_DISCLAIMER = "Detta är vägledning, inte en garanti.";
export const SIMULATED_NOTE =
  "Bilderna analyseras bara i Claude-läge. Detta är allmän vägledning från MCF utifrån dina svar.";

const MCF_SOURCES = "MCF: Utomhusvarning och flyglarm, Brandsäkerhet och Värme";

/** First whole number in the floors field, or null. */
function floorCount(floors: string): number | null {
  const m = floors.match(/\d+/);
  const n = m ? Number(m[0]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 20 ? n : null;
}

/** Rule-based guidance from the form. Never interprets pictures. */
export function simulatedHomeGuidance(form: HomeForm): HomeAnalysis {
  const windows = form.windows.trim();
  const floors = floorCount(form.floors);

  const risks: string[] = [
    "Bostaden kan bli kall snabbt vid strömavbrott på vintern (MCF, Värme).",
    "Utan brandvarnare, brandsläckare och brandfilt är det svårare att hantera en brand (MCF, Brandsäkerhet).",
  ];
  if (windows) risks.push("Rum med fönster kan ge sämre skydd än rum utan fönster (MCF).");

  const rooms: HomeRoom[] = [
    {
      room: "Ett rum utan fönster inomhus",
      reason:
        "MCF: inomhus är bättre än utomhus, helst i ett rum utan fönster. Ett sådant rum kan ge bättre skydd, men appen kan inte veta vilket rum hos er som passar.",
    },
  ];
  if (form.basement === "ja") {
    rooms.push({
      room: "Källaren",
      reason: "Källaren kan ge bättre skydd, men appen kan inte bedöma den. MCF nämner källare som en möjlig skyddad plats vid flyglarm.",
    });
  }

  const actions: HomeAction[] = [
    {
      action:
        floors && floors > 1
          ? `Sätt upp en brandvarnare på varje våning (ni har ${floors} våningar) och kontrollera att de fungerar.`
          : "Sätt upp en brandvarnare på varje våning och kontrollera att den fungerar.",
      source: "MCF",
    },
    { action: "Ha en brandsläckare och en brandfilt hemma, och se till att alla vet var de finns.", source: "MCF" },
    {
      action: "Välj ett rum som värmerum vid strömavbrott, häng filtar för fönstren och vädra regelbundet.",
      source: "MCF",
    },
  ];

  const notSeen = [
    "Byggnadens konstruktion och hur väl den skyddar. Det kan appen inte bedöma.",
    "Hur rummen faktiskt ser ut: bilderna tolkas inte i det här läget.",
  ];
  if (form.basement === "vet ej") notSeen.push("Om det finns en källare. Ta reda på det, till exempel hos hyresvärden eller föreningen.");
  if (windows) notSeen.push(`Fönstrens storlek och skick. Du har angett: ${windows}.`);

  return {
    summary: `Allmän vägledning för ${form.housing} utifrån dina svar. ${MCF_SOURCES}.`,
    risks,
    rooms,
    actions,
    notSeen,
    disclaimer: HOME_DISCLAIMER,
    origin: "simulated",
  };
}

/** What is sent to Claude besides the pictures (task "bostad"). Only the form fields. */
export function homeInput(form: HomeForm): Record<string, string> {
  return {
    uppgift:
      "Analysera bostaden utifrån bilderna och uppgifterna. Peka ut möjliga risker, möjliga rum med bättre skydd och förebyggande åtgärder. Det är vägledning, inte en garanti.",
    bostadstyp: form.housing,
    vaningsplan: form.floors.trim() || "ej angivet",
    fonster: form.windows.trim() || "ej angivet",
    kallare: form.basement,
  };
}

// ---------- Claude's answer ----------

const SOURCES: ActionSource[] = ["MCF", "Ready Together", "AI-förslag"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

// \b only knows ASCII letters, so word edges are written with lookarounds.
const SAFE_WORD = /(?<!\p{L})(?:säker|säkert|säkraste|(?:är|var|vara|blir|bli|förblir)\s+(?:\p{L}+\s+)?säkra)(?!\p{L})/giu;
const NEGATION = /(?<!\p{L})(?:inte|ej|aldrig|ingen|inget|knappast)(?!\p{L})/iu;

/**
 * "säker", "säkert", "säkra" (as in "rummen är säkra") or "säkraste" as a claim ("rummet är säkert").
 * A negation earlier in the same clause is fine: "inte säkert", "kan inte garantera att rummet är säkert".
 * "Säkra fönstren" (an action) is not a claim.
 */
export function claimsSafe(text: string): boolean {
  return text.split(/[.!?;:,\n]/).some((clause) => {
    for (const m of clause.matchAll(SAFE_WORD)) {
      // The match itself may contain the negation ("är inte säkra").
      if (!NEGATION.test(clause.slice(0, m.index + m[0].length - 1))) return true;
    }
    return false;
  });
}

/**
 * Checks Claude's answer against the schema (server/schemas.ts "bostad").
 * Returns null if something is missing or wrong, or if a text claims that something is "säkert" -
 * the caller then shows the rule-based guidance. The disclaimer is always the app's own.
 */
export function parseAiHome(data: unknown): HomeAnalysis | null {
  if (!isRecord(data) || typeof data.sammanfattning !== "string") return null;
  if (!isStrings(data.mojliga_risker) || !isStrings(data.vad_bilden_inte_visar)) return null;
  if (!Array.isArray(data.mojliga_rum_med_battre_skydd) || !Array.isArray(data.atgarder)) return null;
  if (typeof data.forbehall !== "string") return null;

  const rooms: HomeRoom[] = [];
  for (const r of data.mojliga_rum_med_battre_skydd) {
    if (!isRecord(r) || typeof r.rum !== "string" || typeof r.motivering !== "string") return null;
    rooms.push({ room: r.rum, reason: r.motivering });
  }
  const actions: HomeAction[] = [];
  for (const a of data.atgarder) {
    if (!isRecord(a) || typeof a.atgard !== "string" || !a.atgard.trim() || !SOURCES.includes(a.kalla as ActionSource)) return null;
    actions.push({ action: a.atgard, source: a.kalla as ActionSource });
  }

  const all = [data.sammanfattning, ...data.mojliga_risker, ...rooms.flatMap((r) => [r.room, r.reason]), ...actions.map((a) => a.action), ...data.vad_bilden_inte_visar];
  if (all.some(claimsSafe)) return null;

  return {
    summary: data.sammanfattning,
    risks: data.mojliga_risker,
    rooms,
    actions,
    notSeen: data.vad_bilden_inte_visar,
    disclaimer: HOME_DISCLAIMER,
    origin: "ai",
  };
}

// ---------- Quests ----------

function slug(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40);
}

/** Same action text always gives the same id, so "Gör till uppgift" cannot create duplicates. */
export function homeActionQuestId(action: HomeAction): string {
  return `bostad-${slug(action.action)}`;
}

function categoryFor(action: string): CustomQuest["category"] {
  return /värm|filt|kall/i.test(action) && !/brandfilt/i.test(action) ? "Värme" : "Hälsa och hygien";
}

export function questFromHomeAction(action: HomeAction, origin: "rules" | "ai"): CustomQuest {
  return {
    id: homeActionQuestId(action),
    title: action.action.length > 60 ? `${action.action.slice(0, 57).trimEnd()} …` : action.action,
    description: action.action,
    why: "Förslag från bostadsanalysen. Det är vägledning, inte en garanti.",
    category: categoryFor(action.action),
    source: action.source,
    origin,
    linkedGap: homeActionQuestId(action),
    sourceSection: action.source === "MCF" ? "Brandsäkerhet och värme" : undefined,
  };
}
