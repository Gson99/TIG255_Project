// Gemini (Google, gratisnivå) är appens AI-tjänst bakom /api-endpoints.
// Systemprompt, kunskapsbas, skills, verktyg och JSON-scheman delas med den lokala reservmodellen.
// Verifierat mot typerna i @google/genai (inga gissade metodnamn).
import {
  ApiError,
  FinishReason,
  GoogleGenAI,
  type Content,
  type FunctionDeclaration,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type Part,
} from "@google/genai";
import { REFUSAL_MESSAGE, splitImages, type ApiFailure, type ChatResult, type StructuredResult } from "./common";
import { getFallbackModels, getGeminiKey } from "./config";
import { buildSystem, formatChunk, stableStringify, type SystemBlock } from "./prompt";
import { getKnowledge } from "./rag";
import { toSource, type KnowledgeSearch } from "./rag/types";
import { STRUCTURED_TASKS } from "./schemas";
import type { SkillName } from "./skills";
import { emptyToolState, executeTool, TOOL_DEFINITIONS, type ToolContext, type ToolState } from "./tools";
import { validate, type JsonSchema } from "./validate";
import type { HomeImage } from "../src/logic/homeImages";

/** Det minsta vi behöver av SDK:n. Gör att loopen kan testas med en mockad klient. */
export interface GeminiClient {
  stream(params: GenerateContentParameters): Promise<AsyncIterable<GenerateContentResponse>>;
  generate(params: GenerateContentParameters): Promise<GenerateContentResponse>;
}

/** Svar som betyder att Googles server är överbelastad eller har tillfälligt fel. */
export const OVERLOAD_STATUSES = [500, 502, 503, 504];

export function createGeminiClient(apiKey = getGeminiKey()): GeminiClient {
  const ai = new GoogleGenAI({
    apiKey,
    // Varje anrop får högst 45 sekunder. SDK:n försöker en gång till vid överbelastning.
    httpOptions: { timeout: 45_000, retryOptions: { attempts: 2, initialDelay: 0.5, maxDelay: 2, httpStatusCodes: OVERLOAD_STATUSES } },
  });
  const base: GeminiClient = {
    stream: (params) => ai.models.generateContentStream(params),
    generate: (params) => ai.models.generateContent(params),
  };
  return withFallbackModels(base, getFallbackModels());
}

/**
 * Byter till nästa Gemini-modell när modellen är överbelastad (5xx) eller dess gratiskvot är slut (429,
 * kvoten gäller per modell). Andra fel kastas direkt. Ger upp med det sista felet när alla modeller provats.
 */
export function withFallbackModels(base: GeminiClient, fallbackModels: string[]): GeminiClient {
  async function run<T>(params: GenerateContentParameters, call: (p: GenerateContentParameters) => Promise<T>): Promise<T> {
    const models = [params.model, ...fallbackModels.filter((m) => m && m !== params.model)];
    let last: unknown;
    for (const model of models) {
      if (params.config?.abortSignal?.aborted) break;
      try {
        return await call({ ...params, model });
      } catch (err) {
        last = err;
        const switchModel = err instanceof ApiError && (err.status === 429 || OVERLOAD_STATUSES.includes(err.status));
        if (!switchModel) throw err;
        console.warn(`[ai] ${model} svarade ${(err as ApiError).status}, provar nästa modell`);
      }
    }
    throw last;
  }
  return {
    stream: (params) => run(params, (p) => base.stream(p)),
    generate: (params) => run(params, (p) => base.generate(p)),
  };
}

// ---------- Felhantering (HTTP-status, ingen strängmatchning) ----------

export function describeGeminiError(err: unknown): ApiFailure {
  if (err instanceof ApiError) {
    switch (err.status) {
      case 401:
      case 403:
        return { code: "no_key", message: "API-nyckeln saknas eller är ogiltig. Kontrollera GEMINI_API_KEY på servern." };
      case 404:
        return { code: "api_error", message: "Modellen hittades inte. Kontrollera GEMINI_MODEL på servern." };
      case 400:
        return {
          code: "bad_request",
          message: "Anropet till AI:n avvisades. Kontrollera att GEMINI_API_KEY är giltig, eller försök med en kortare fråga.",
        };
      case 429:
        return {
          code: "api_error",
          message:
            "Gratiskvoten hos Gemini är slut för stunden (per minut eller per dag). Vänta en stund och försök igen.",
        };
      case 500:
      case 502:
      case 503:
      case 504:
        return { code: "api_error", message: "Geminis servrar hos Google är överbelastade just nu. Försök igen om en stund." };
      default:
        return { code: "api_error", message: "AI-tjänsten svarade med ett fel. Försök igen om en stund." };
    }
  }
  return { code: "api_error", message: "Kunde inte nå AI-tjänsten. Kontrollera internetanslutningen och försök igen." };
}

/** True när Gemini inte gick att nå, kvoten är slut eller tjänsten har fel. Då kan den lokala modellen svara. */
export function isGeminiUnreachable(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 429 || err.status >= 500;
  return err instanceof Error && err.name !== "AbortError";
}

// ---------- Översättning till Geminis format ----------

/** Systemblocken slås ihop till en text. Gemini cachar själv upprepade prefix (implicit caching). */
export function systemText(system: SystemBlock[]): string {
  return system.map((b) => b.text).join("\n\n");
}

/** Verktygen i Geminis format. Verktyg utan parametrar får inget schema (så vill Gemini ha det). */
export const FUNCTION_DECLARATIONS: FunctionDeclaration[] = TOOL_DEFINITIONS.map((t) => {
  const schema = t.input_schema as { properties?: Record<string, unknown> };
  const hasParams = schema.properties !== undefined && Object.keys(schema.properties).length > 0;
  return {
    name: t.name,
    description: t.description,
    ...(hasParams ? { parametersJsonSchema: t.input_schema } : {}),
  };
});

/** Stopp som betyder att Gemini vägrade av säkerhetsskäl. Behandlas som "refusal". */
const BLOCKED: ReadonlySet<string> = new Set<string>([
  FinishReason.SAFETY,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
  FinishReason.RECITATION,
]);

function isBlocked(response: GenerateContentResponse, finish: string | undefined): boolean {
  return Boolean(response.promptFeedback?.blockReason) || (finish !== undefined && BLOCKED.has(finish));
}

/** Synlig text i en lista med delar. Tankedelar (thought) visas aldrig. */
export function partsText(parts: Part[]): string {
  return parts.map((p) => (p.text && !p.thought ? p.text : "")).join("");
}

// ---------- Chatt med manuell verktygsloop ----------

export interface GeminiChatSettings {
  client: GeminiClient;
  model: string;
  system: SystemBlock[];
  messages: { role: "user" | "assistant"; content: string }[];
  ctx: ToolContext;
  search: KnowledgeSearch;
  maxTurns?: number;
  maxTokens?: number;
  onText?: (delta: string) => void;
  signal?: AbortSignal;
}

const TRUNCATED_NOTE = "\n\n[Svaret blev avkortat.]";
const LOOP_LIMIT_NOTE = "\n\n[Jag hann inte slutföra alla steg. Fråga igen om du vill att jag fortsätter.]";

export async function runGeminiChat(s: GeminiChatSettings): Promise<ChatResult> {
  const contents: Content[] = s.messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const state: ToolState = emptyToolState();
  // Varje tur är ett anrop mot gratiskvoten, så loopen hålls kort.
  const maxTurns = s.maxTurns ?? 4;
  let text = "";
  let needsBreak = false;

  const emit = (delta: string) => {
    if (!delta) return;
    if (needsBreak && text && !text.endsWith("\n")) {
      text += "\n\n";
      s.onText?.("\n\n");
    }
    needsBreak = false;
    text += delta;
    s.onText?.(delta);
  };
  const note = (n: string) => {
    text += n;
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
    const stream = await s.client.stream({
      model: s.model,
      contents,
      config: {
        systemInstruction: systemText(s.system),
        tools: [{ functionDeclarations: FUNCTION_DECLARATIONS }],
        maxOutputTokens: s.maxTokens ?? 8192,
        abortSignal: s.signal,
      },
    });

    const modelParts: Part[] = [];
    let finish_: string | undefined;
    let blocked = false;
    for await (const chunk of stream) {
      if (s.signal?.aborted) return finish("aborted");
      const candidate = chunk.candidates?.[0];
      if (candidate?.finishReason) finish_ = candidate.finishReason;
      if (isBlocked(chunk, finish_)) blocked = true;
      const parts = candidate?.content?.parts ?? [];
      modelParts.push(...parts);
      if (!blocked) emit(partsText(parts));
    }

    // Kontrollera stoppet innan något annat. Inga verktyg körs om svaret stoppades.
    if (blocked) return finish("refusal");
    if (finish_ === FinishReason.MAX_TOKENS) {
      note(TRUNCATED_NOTE);
      return finish("max_tokens");
    }

    const calls = modelParts.filter((p) => p.functionCall);
    if (calls.length === 0) return finish("end_turn");

    // Hela modellens tur (även tankesignaturer) skickas tillbaka oförändrad, följd av alla svar i ett meddelande.
    contents.push({ role: "model", parts: modelParts });
    const responses: Part[] = calls.map((p) => {
      const call = p.functionCall!;
      const r = executeTool(call.name ?? "", call.args ?? {}, s.ctx, s.search, state);
      return {
        functionResponse: {
          ...(call.id ? { id: call.id } : {}),
          name: call.name,
          response: r.isError ? { error: r.content } : { output: r.content },
        },
      };
    });
    contents.push({ role: "user", parts: responses });
    needsBreak = true;
  }

  note(LOOP_LIMIT_NOTE);
  return finish("tool_loop_limit");
}

// ---------- Strukturerad utdata ----------

export interface GeminiStructuredSettings {
  client: GeminiClient;
  model: string;
  skill: SkillName | null;
  task: string;
  input: unknown;
  schema: JsonSchema;
  ctx: ToolContext;
  search?: KnowledgeSearch;
  signal?: AbortSignal;
}

/** Bilderna först, texten sist. */
export function buildGeminiParts(images: HomeImage[], text: string): Part[] {
  return [...images.map((img): Part => ({ inlineData: { mimeType: img.media_type, data: img.data } })), { text }];
}

export async function runGeminiStructured(s: GeminiStructuredSettings): Promise<StructuredResult> {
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

  const hits = search.search(`${instruktion} ${inputText.slice(0, 500)}`, 5);
  const gruppdata = stableStringify({ karta: s.ctx.map, plan: s.ctx.plan, quests: s.ctx.quests });
  const userText = [
    `${imageNote}Uppgift: ${instruktion}`,
    `Indata (JSON):\n${inputText}`,
    `Gruppens övriga data (JSON):\n${gruppdata}`,
    `Relevanta utdrag ur kunskapsbasen:\n${hits.length ? hits.map((h) => formatChunk(h.chunk)).join("\n\n") : "Inget hittades i kunskapsbasen"}`,
    "Svara bara med JSON enligt schemat.",
  ].join("\n\n");

  const response = await s.client.generate({
    model: s.model,
    contents: [{ role: "user", parts: buildGeminiParts(split.images, userText) }],
    config: {
      systemInstruction: systemText(buildSystem({ skill: s.skill, profile: s.ctx.profile })),
      responseMimeType: "application/json",
      responseJsonSchema: s.schema,
      maxOutputTokens: 8192,
      abortSignal: s.signal,
    },
  });

  const finish = response.candidates?.[0]?.finishReason;
  if (isBlocked(response, finish)) return { ok: false, code: "refusal", message: REFUSAL_MESSAGE };
  if (finish === FinishReason.MAX_TOKENS) {
    return { ok: false, code: "api_error", message: "Svaret blev för långt och avkortades. Försök igen med mindre indata." };
  }

  const raw = partsText(response.candidates?.[0]?.content?.parts ?? []);
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, code: "api_error", message: "AI:n gav ett svar som inte gick att läsa. Försök igen." };
  }
  if (validate(s.schema, data).length > 0) {
    return { ok: false, code: "api_error", message: "AI:ns svar hade fel format. Försök igen." };
  }
  return { ok: true, data, sources: hits.map((h) => toSource(h.chunk)) };
}
