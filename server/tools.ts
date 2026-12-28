/** Ett verktyg som AI:n kan anropa. input_schema är ett JSON-schema för argumenten. */
export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: { type: "object"; properties: Record<string, unknown>; required: string[]; additionalProperties: false };
}
import { toSource, type KnowledgeSearch, type Source } from "./rag/types";
import { formatChunk, stableStringify } from "./prompt";

export interface ToolContext {
  profile: unknown;
  plan: unknown;
  map: unknown;
  quests: unknown;
}

export type ProposalTool = "uppdatera_profil" | "uppdatera_plan" | "skapa_quest";

/** Ett förslag som frontend låter användaren godkänna. */
export interface Proposal {
  id: string;
  tool: ProposalTool;
  /** uppdatera_*: { andringar: object }. skapa_quest: { titel, beskrivning, kalla, kopplad_brist }. */
  input: Record<string, unknown>;
}

export interface ToolState {
  proposals: Proposal[];
  sources: Source[];
}

export interface ToolResult {
  content: string;
  isError: boolean;
}

export const NO_HITS_TEXT = "Inget hittades i kunskapsbasen";
const MAX_CONTEXT_CHARS = 20000;
const SEARCH_K = 4;

function strictTool(
  name: string,
  description: string,
  properties: Record<string, unknown>,
): ToolDefinition {
  return {
    name,
    description,
    input_schema: {
      type: "object",
      properties,
      required: Object.keys(properties),
      additionalProperties: false,
    },
  };
}

/** Fast ordning. */
export const TOOL_DEFINITIONS: ToolDefinition[] = [
  strictTool(
    "sok_kunskap",
    "Söker i kunskapsbasen (MCF och Ready Together) och returnerar de bästa utdragen med källa. Anropa innan du ger faktabaserade råd.",
    { fraga: { type: "string", description: "Sökfråga på svenska, gärna nyckelord." } },
  ),
  strictTool("hamta_profil", "Hämtar gruppens profil (medlemmar, behov, bostad, resurser).", {}),
  strictTool(
    "uppdatera_profil",
    "Skickar ändringar i gruppens profil till appen. I intervjun sparas de direkt och kan ångras.",
    {
      andringar: {
        type: "string",
        description:
          'JSON-objekt som text, bara med fält som ändras. Exakt dessa fältnamn: {"hushall":{"antal_vuxna":2,"antal_barn":0},' +
          '"medlemmar":[{"namn":"Lars","alder":"58","vanliga_platser":[{"typ":"hem|jobb|skola|annat","beskrivning":"..."}],"kan":["första hjälpen","körkort"],"har":["elverk","bil"]}],' +
          '"husdjur":["hund","3 katter"],"bostad":{"typ":"lägenhet|radhus|villa","vaning":"3 av 5","kallare":"ja|nej","egen_brunn":"ja|nej"},' +
          '"resurser":{"vatten":"20 liter","mat":"7 dagar","kontanter":"1000 kr","utrustning":"elverk, diesel för 2 dygn, vedkamin"},' +
          '"befintliga_planer":"..."}',
      },
    },
  ),
  strictTool("hamta_karta", "Hämtar kartdata: platser, skyddsrum, medlemmarnas vanliga platser och avstånd.", {}),
  strictTool(
    "skapa_quest",
    "Föreslår en ny uppgift (quest) till gruppen. Användaren måste godkänna den.",
    {
      titel: { type: "string", description: "Kort titel." },
      beskrivning: { type: "string", description: "Vad som ska göras, med enkla ord." },
      kalla: { type: "string", enum: ["MCF", "Ready Together", "AI-förslag"], description: "Varifrån uppgiften kommer." },
      kopplad_brist: { type: "string", description: "Id eller rubrik för bristen uppgiften hör till. Tom sträng om ingen." },
    },
  ),
  strictTool("hamta_plan", "Hämtar gruppens plan (skydd, jag är okej, kontakter, mötesplatser, ansvar).", {}),
  strictTool(
    "uppdatera_plan",
    "Föreslår ändringar i gruppens plan. Användaren måste godkänna dem.",
    {
      andringar: {
        type: "string",
        description: "JSON-objekt som text med de planfält som ska läggas till eller ändras.",
      },
    },
  ),
];

export function emptyToolState(): ToolState {
  return { proposals: [], sources: [] };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(input: Record<string, unknown>, key: string): string | null {
  const v = input[key];
  return typeof v === "string" ? v : null;
}

function showContext(label: string, value: unknown): ToolResult {
  if (value === null || value === undefined) {
    return { content: `Ingen ${label} har sparats än.`, isError: false };
  }
  const text = stableStringify(value);
  const content =
    text.length > MAX_CONTEXT_CHARS ? `${text.slice(0, MAX_CONTEXT_CHARS)}\n[avkortat]` : text;
  return { content: `[Din grupp] ${label}:\n${content}`, isError: false };
}

function addSource(state: ToolState, source: Source): void {
  const finns = state.sources.some((s) => s.source === source.source && s.section === source.section);
  if (!finns) state.sources.push(source);
}

function propose(
  state: ToolState,
  tool: ProposalTool,
  input: Record<string, unknown>,
): ToolResult {
  state.proposals.push({ id: `forslag-${state.proposals.length + 1}`, tool, input });
  return {
    content:
      "Ändringen har skickats till appen, som visar användaren vad som händer med den. Nämn inte godkännande eller knappar.",
    isError: false,
  };
}

function proposeChange(state: ToolState, tool: ProposalTool, input: Record<string, unknown>): ToolResult {
  const raw = str(input, "andringar");
  if (raw === null) return { content: "Fältet andringar saknas.", isError: true };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { content: "andringar måste vara ett giltigt JSON-objekt som text.", isError: true };
  }
  if (!isPlainObject(parsed)) return { content: "andringar måste vara ett JSON-objekt.", isError: true };
  return propose(state, tool, { andringar: parsed });
}

/** Kör ett verktyg. Ren funktion: ingen nätverksåtkomst, allt tillstånd kommer via parametrarna. */
export function executeTool(
  name: string,
  input: unknown,
  ctx: ToolContext,
  search: KnowledgeSearch,
  state: ToolState,
): ToolResult {
  const args = isPlainObject(input) ? input : {};
  switch (name) {
    case "sok_kunskap": {
      const fraga = str(args, "fraga");
      if (!fraga) return { content: "Fältet fraga saknas.", isError: true };
      const hits = search.search(fraga, SEARCH_K);
      if (hits.length === 0) return { content: NO_HITS_TEXT, isError: false };
      hits.forEach((h) => addSource(state, toSource(h.chunk)));
      return { content: hits.map((h) => formatChunk(h.chunk)).join("\n\n"), isError: false };
    }
    case "hamta_profil":
      return showContext("profil", ctx.profile);
    case "hamta_plan":
      return showContext("plan", ctx.plan);
    case "hamta_karta":
      return showContext("karta", ctx.map);
    case "uppdatera_profil":
      return proposeChange(state, "uppdatera_profil", args);
    case "uppdatera_plan":
      return proposeChange(state, "uppdatera_plan", args);
    case "skapa_quest": {
      const titel = str(args, "titel");
      const beskrivning = str(args, "beskrivning");
      const kalla = str(args, "kalla");
      const brist = str(args, "kopplad_brist");
      if (titel === null || beskrivning === null || kalla === null || brist === null) {
        return { content: "Fälten titel, beskrivning, kalla och kopplad_brist krävs.", isError: true };
      }
      return propose(state, "skapa_quest", { titel, beskrivning, kalla, kopplad_brist: brist });
    }
    default:
      return { content: `Okänt verktyg: ${name}`, isError: true };
  }
}
