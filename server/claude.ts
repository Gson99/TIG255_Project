import Anthropic from "@anthropic-ai/sdk";
import { checkImages, type HomeImage } from "../src/logic/homeImages";
import { FALLBACK_BETA } from "./config";
import { buildSystem, stableStringify, formatChunk, type SystemBlock } from "./prompt";
import { getKnowledge } from "./rag";
import { toSource, type KnowledgeSearch, type Source } from "./rag/types";
import { STRUCTURED_TASKS } from "./schemas";
import type { SkillName } from "./skills";
import {
  emptyToolState,
  executeTool,
  TOOL_DEFINITIONS,
  type Proposal,
  type ToolContext,
  type ToolState,
} from "./tools";
import { validate, type JsonSchema } from "./validate";

type Params = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
type Message = Anthropic.Beta.BetaMessage;
type MessageParam = Anthropic.Beta.BetaMessageParam;
export type Effort = "low" | "medium";

/** Det minsta vi behöver av en SDK-ström. Gör att loopen kan testas med en mockad klient. */
export interface MessageStreamLike {
  on(event: "text", listener: (delta: string) => void): void;
  /** Ett färdigt innehållsblock. Används för att upptäcka fallback-block mitt i strömmen. */
  on(event: "contentBlock", listener: (block: { type: string }) => void): void;
  /** Avbryter anropet mot Claude (när webbläsaren kopplat ifrån). */
  abort(): void;
  finalMessage(): Promise<Message>;
}

export interface ClaudeClient {
  stream(params: Params): MessageStreamLike;
  /** signal: avbryter anropet (när webbläsaren kopplat ifrån). */
  create(params: Params, signal?: AbortSignal): Promise<Message>;
}

/** Kopplar den riktiga SDK:n (beta-endpointen, krävs för server-side fallback) till ClaudeClient. */
export function createClaudeClient(sdk: Anthropic = new Anthropic()): ClaudeClient {
  return {
    stream(params) {
      const stream = sdk.beta.messages.stream(params);
      return {
        on: (event: "text" | "contentBlock", listener: (arg: never) => void) => {
          stream.on(event, listener as never);
        },
        abort: () => stream.abort(),
        finalMessage: () => stream.finalMessage(),
      };
    },
    create: (params, signal) => sdk.beta.messages.create(params, { signal }),
  };
}

// ---------- Felhantering (typade fel, ingen strängmatchning) ----------

export type ErrorCode = "no_key" | "refusal" | "api_error" | "bad_request";

export interface ApiFailure {
  code: ErrorCode;
  message: string;
}

export const REFUSAL_MESSAGE =
  "AI:n kunde inte svara på det här. Försök formulera frågan på ett annat sätt, eller sök information hos MCF eller Krisinformation.se.";

/** Mest specifika klassen först. */
export function describeError(err: unknown): ApiFailure {
  if (err instanceof Anthropic.AuthenticationError) {
    return { code: "no_key", message: "API-nyckeln saknas eller är ogiltig. Kontrollera ANTHROPIC_API_KEY på servern." };
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return { code: "api_error", message: "Nyckeln har inte behörighet att använda den här modellen eller funktionen." };
  }
  if (err instanceof Anthropic.NotFoundError) {
    return { code: "api_error", message: "Modellen hittades inte. Kontrollera CLAUDE_MODEL på servern." };
  }
  if (err instanceof Anthropic.BadRequestError) {
    return { code: "bad_request", message: "Anropet till AI:n avvisades. Försök igen med en kortare eller enklare fråga." };
  }
  if (err instanceof Anthropic.RateLimitError) {
    return { code: "api_error", message: "AI-tjänsten har för många anrop just nu. Vänta en stund och försök igen." };
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return { code: "api_error", message: "Kunde inte nå AI-tjänsten. Kontrollera internetanslutningen och försök igen." };
  }
  if (err instanceof Anthropic.APIError) {
    return { code: "api_error", message: "AI-tjänsten svarade med ett fel. Försök igen om en stund." };
  }
  return { code: "api_error", message: "Något gick fel på servern. Försök igen." };
}

// ---------- Chatt med manuell verktygsloop ----------

export interface ChatSettings {
  client: ClaudeClient;
  model: string;
  system: SystemBlock[];
  messages: { role: "user" | "assistant"; content: string }[];
  ctx: ToolContext;
  search: KnowledgeSearch;
  effort: Effort;
  maxTurns?: number;
  maxTokens?: number;
  onText?: (delta: string) => void;
  /** Anropas när ett fallback-block dyker upp: `keep` är den text som fortfarande gäller. */
  onReset?: (keep: string) => void;
  /** Avbryter strömmen och verktygsloopen. */
  signal?: AbortSignal;
}

export interface ChatResult {
  text: string;
  stopReason: string;
  sources: Source[];
  proposals: Proposal[];
}

/**
 * Vid server-side fallback ligger den vägrande modellens text före ett block av typen "fallback",
 * och ersättningsmodellens text efter. Bara det som kommer efter det sista fallback-blocket gäller.
 */
export function afterLastFallback<T extends { type: string }>(content: T[]): T[] {
  const last = content.map((b) => b.type).lastIndexOf("fallback");
  return last === -1 ? content : content.slice(last + 1);
}

export function textOf(content: { type: string }[]): string {
  return afterLastFallback(content)
    .map((b) => (b.type === "text" ? ((b as { text?: string }).text ?? "") : ""))
    .join("");
}

/** Hela innehållet till historiken, utom verktygsanrop före sista fallback-blocket (de får inget tool_result). */
function historyContent(content: Anthropic.Beta.BetaContentBlock[]): Anthropic.Beta.BetaContentBlockParam[] {
  const last = content.map((b) => b.type).lastIndexOf("fallback");
  return content.filter((b, i) => !(b.type === "tool_use" && i < last)) as Anthropic.Beta.BetaContentBlockParam[];
}

const TRUNCATED_NOTE = "\n\n[Svaret blev avkortat.]";
const LOOP_LIMIT_NOTE = "\n\n[Jag hann inte slutföra alla steg. Fråga igen om du vill att jag fortsätter.]";

function baseParams(s: ChatSettings, messages: MessageParam[]): Params {
  return {
    model: s.model,
    max_tokens: s.maxTokens ?? 16000,
    system: s.system,
    messages,
    tools: TOOL_DEFINITIONS,
    output_config: { effort: s.effort },
    betas: [FALLBACK_BETA],
    fallbacks: "default",
  };
}

export async function runChat(s: ChatSettings): Promise<ChatResult> {
  const messages: MessageParam[] = s.messages.map((m) => ({ role: m.role, content: m.content }));
  const state: ToolState = emptyToolState();
  const maxTurns = s.maxTurns ?? 6;
  let text = ""; // slutgiltig text: bara det som kommer efter sista fallback-blocket i varje tur
  let streamed = ""; // det som hittills skickats till klienten
  let needsBreak = false;

  const emit = (delta: string) => {
    if (needsBreak && streamed && !streamed.endsWith("\n")) {
      streamed += "\n\n";
      s.onText?.("\n\n");
    }
    needsBreak = false;
    streamed += delta;
    s.onText?.(delta);
  };
  const note = (n: string) => {
    text += n;
    streamed += n;
    s.onText?.(n);
  };
  const finish = (stopReason: string): ChatResult => ({
    text,
    stopReason,
    sources: state.sources,
    proposals: state.proposals,
  });

  for (let turn = 0; turn < maxTurns; turn++) {
    if (s.signal?.aborted) return finish("aborted");
    const stream = s.client.stream(baseParams(s, messages));
    stream.on("text", emit);
    stream.on("contentBlock", (block) => {
      if (block.type !== "fallback") return;
      streamed = text; // släng den vägrande modellens text, behåll tidigare turer
      s.onReset?.(text);
      needsBreak = true; // blank line between earlier turns and the replacement model's text
    });
    const onAbort = () => stream.abort();
    s.signal?.addEventListener("abort", onAbort, { once: true });
    let message: Message;
    try {
      message = await stream.finalMessage();
    } finally {
      s.signal?.removeEventListener("abort", onAbort);
    }
    const stop = message.stop_reason;

    // Kontrollera stop_reason innan något annat. Inga verktyg körs vid refusal eller max_tokens.
    if (stop === "refusal") return finish("refusal");

    const turnText = textOf(message.content);
    if (turnText) text = text && !text.endsWith("\n") ? `${text}\n\n${turnText}` : text + turnText;
    streamed = text;

    if (stop === "max_tokens") {
      note(TRUNCATED_NOTE);
      return finish("max_tokens");
    }

    const content = historyContent(message.content);
    if (stop === "pause_turn") {
      messages.push({ role: "assistant", content });
      needsBreak = true;
      continue;
    }
    if (stop === "tool_use") {
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const block of afterLastFallback(message.content)) {
        if (block.type !== "tool_use") continue;
        const r = executeTool(block.name, block.input, s.ctx, s.search, state);
        results.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: r.content,
          ...(r.isError ? { is_error: true } : {}),
        });
      }
      messages.push({ role: "assistant", content });
      messages.push({ role: "user", content: results });
      needsBreak = true;
      continue;
    }
    return finish(stop ?? "end_turn");
  }

  note(LOOP_LIMIT_NOTE);
  return finish("tool_loop_limit");
}

// ---------- Strukturerad utdata ----------

export interface StructuredSettings {
  client: ClaudeClient;
  model: string;
  skill: SkillName | null;
  task: string;
  input: unknown;
  schema: JsonSchema;
  ctx: ToolContext;
  search?: KnowledgeSearch;
  /** Avbryter Claude-anropet. */
  signal?: AbortSignal;
}

export type StructuredResult =
  | { ok: true; data: unknown; sources: Source[] }
  | { ok: false; code: ErrorCode; message: string };

/**
 * Plockar ut bilderna (fältet "bilder") ur indata. Bara uppgiften "bostad" tar emot bilder.
 * Bilddata hamnar aldrig i texten och loggas aldrig.
 */
export function splitImages(task: string, input: unknown): { rest: unknown; images: HomeImage[] } | { error: string } {
  if (typeof input !== "object" || input === null || Array.isArray(input) || !("bilder" in input)) {
    return { rest: input, images: [] };
  }
  const { bilder, ...rest } = input as Record<string, unknown>;
  if (task !== "bostad") return { error: "Den här uppgiften tar inte emot bilder." };
  const check = checkImages(bilder);
  if (!check.ok) return { error: check.message };
  return { rest, images: check.images };
}

/** Användarmeddelandet: bildblocken först, textblocket sist. Utan bilder blir det bara texten. */
export function buildUserContent(images: HomeImage[], text: string): string | Anthropic.Beta.BetaContentBlockParam[] {
  if (images.length === 0) return text;
  return [
    ...images.map(
      (img): Anthropic.Beta.BetaImageBlockParam => ({
        type: "image",
        source: { type: "base64", media_type: img.media_type, data: img.data },
      }),
    ),
    { type: "text", text },
  ];
}

export async function runStructured(s: StructuredSettings): Promise<StructuredResult> {
  const search = s.search ?? getKnowledge().search;
  const task = STRUCTURED_TASKS[s.task];
  const instruktion = task ? task.instruktion : s.task;
  const split = splitImages(s.task, s.input);
  if ("error" in split) return { ok: false, code: "bad_request", message: split.error };
  const inputText = stableStringify(split.rest);
  const imageNote =
    split.images.length > 0
      ? `${split.images.length} bild(er) bifogas ovanför den här texten. Beskriv bara det du ser.\n\n`
      : "";

  // Hämta relevanta utdrag så att källorna kan visas. De ligger också i det cachade systemblocket.
  const hits = search.search(`${instruktion} ${inputText.slice(0, 500)}`, 5);
  const gruppdata = stableStringify({ karta: s.ctx.map, plan: s.ctx.plan, quests: s.ctx.quests });
  const userText = [
    `${imageNote}Uppgift: ${instruktion}`,
    `Indata (JSON):\n${inputText}`,
    `Gruppens övriga data (JSON):\n${gruppdata}`,
    `Relevanta utdrag ur kunskapsbasen:\n${hits.length ? hits.map((h) => formatChunk(h.chunk)).join("\n\n") : "Inget hittades i kunskapsbasen"}`,
    "Svara bara med JSON enligt schemat.",
  ].join("\n\n");

  const message = await s.client.create(
    {
      model: s.model,
      max_tokens: 16000,
      system: buildSystem({ skill: s.skill, profile: s.ctx.profile }),
      messages: [{ role: "user", content: buildUserContent(split.images, userText) }],
      output_config: { effort: "medium", format: { type: "json_schema", schema: s.schema as Record<string, unknown> } },
      betas: [FALLBACK_BETA],
      fallbacks: "default",
    },
    s.signal,
  );

  if (message.stop_reason === "refusal") return { ok: false, code: "refusal", message: REFUSAL_MESSAGE };
  if (message.stop_reason === "max_tokens") {
    return { ok: false, code: "api_error", message: "Svaret blev för långt och avkortades. Försök igen med mindre indata." };
  }

  const raw = textOf(message.content);
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, code: "api_error", message: "AI:n gav ett svar som inte gick att läsa. Försök igen." };
  }
  const errors = validate(s.schema, data);
  if (errors.length > 0) {
    return { ok: false, code: "api_error", message: "AI:ns svar hade fel format. Försök igen." };
  }
  return { ok: true, data, sources: hits.map((h) => toSource(h.chunk)) };
}

/** Effort per skill: "low" för vanlig chatt, "medium" för analys, övning, plan och bostad. */
export function effortForSkill(skill: SkillName | null): Effort {
  return skill === "hemberedskapsanalys" || skill === "gruppplan" || skill === "krisovning" || skill === "bostadsanalys"
    ? "medium"
    : "low";
}
