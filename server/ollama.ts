// Lokal reservmodell (Llama via Ollama). Används när Gemini inte går att nå, till exempel utan internet.
// Samma systemprompt, skills, verktyg och JSON-scheman som molnvägen. RAG: modellen får bara de mest relevanta
// delarna av kunskapsbasen (en liten lokal modell rymmer inte hela), och ska bara svara utifrån dem.
// API: Ollamas /api/chat och /api/tags (https://github.com/ollama/ollama/blob/main/docs/api.md).
import { splitImages, type ChatResult, type StructuredResult } from "./common";
import { getLocalModel, getOllamaUrl } from "./config";
import { buildSystem, formatChunk, stableStringify } from "./prompt";
import { getKnowledge } from "./rag";
import { toSource, type KnowledgeSearch } from "./rag/types";
import { STRUCTURED_TASKS } from "./schemas";
import type { SkillName } from "./skills";
import { emptyToolState, executeTool, TOOL_DEFINITIONS, type ToolContext, type ToolState } from "./tools";
import { validate, type JsonSchema } from "./validate";

export type OllamaFetch = (url: string, init?: RequestInit) => Promise<Response>;

const CHECK_TIMEOUT_MS = 1500;
const ANSWER_TIMEOUT_MS = 180_000;
/** Utdrag ur kunskapsbasen som den lokala modellen får per fråga. */
const LOCAL_CHUNKS = 6;
/** Ollamas standard är ett litet kontextfönster. Systemprompt + utdrag + historik behöver mer. */
const NUM_CTX = 16_384;

export const LOCAL_NAME = "Lokal AI";

type OllamaToolCall = { function: { name: string; arguments: unknown } };
type OllamaMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  images?: string[];
  tool_calls?: OllamaToolCall[];
  tool_name?: string;
};
type OllamaResponse = { message?: { content?: string; tool_calls?: OllamaToolCall[] }; done_reason?: string };

/** Fel från Ollama. `status` är HTTP-status, 0 betyder att Ollama inte gick att nå. */
export class OllamaError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "OllamaError";
    this.status = status;
  }
}

const defaultFetch: OllamaFetch = (url, init) => fetch(url, init);

/** Modellen som används lokalt, eller null om Ollama inte är igång eller saknar modeller. */
export async function checkLocalModel(fetchFn: OllamaFetch = defaultFetch): Promise<string | null> {
  try {
    const res = await fetchFn(`${getOllamaUrl()}/api/tags`, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    if (!res.ok) return null;
    const data = (await res.json()) as { models?: { name?: string }[] };
    const names = (data.models ?? []).map((m) => m.name).filter((n): n is string => typeof n === "string");
    if (names.length === 0) return null;
    const wanted = getLocalModel();
    return names.find((n) => n === wanted || n === `${wanted}:latest`) ?? names[0];
  } catch {
    return null;
  }
}

/** Samma verktyg som molnvägen, i Ollamas format. */
export const OLLAMA_TOOLS = TOOL_DEFINITIONS.map((t) => ({
  type: "function" as const,
  function: { name: t.name, description: t.description, parameters: t.input_schema },
}));

/**
 * Modeller som "tänker" (t.ex. qwen3.5) skriver långa resonemang innan svaret. På en dator utan grafikkort
 * tar det minuter, så tänkandet stängs av. Modeller som inte stöder inställningen får anropet utan den.
 */
let thinkSupported = true;

async function callOllama(fetchFn: OllamaFetch, body: Record<string, unknown>, signal?: AbortSignal): Promise<OllamaResponse> {
  const timeout = AbortSignal.timeout(ANSWER_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetchFn(`${getOllamaUrl()}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, ...(thinkSupported ? { think: false } : {}), stream: false, options: { num_ctx: NUM_CTX, temperature: 0.2 } }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch {
    throw new OllamaError(0, "Den lokala AI:n (Ollama) gick inte att nå.");
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (thinkSupported && res.status === 400 && /think/i.test(text)) {
      thinkSupported = false;
      return callOllama(fetchFn, body, signal);
    }
    throw new OllamaError(res.status, text.slice(0, 300) || `Ollama svarade ${res.status}`);
  }
  return (await res.json()) as OllamaResponse;
}

function systemText(skill: SkillName | null, profile: unknown, search: KnowledgeSearch, query: string): string {
  const hits = search.search(query, LOCAL_CHUNKS);
  return buildSystem({ skill, profile, chunks: hits.map((h) => h.chunk) })
    .map((b) => b.text)
    .join("\n\n");
}

// ---------- Chatt med verktygsloop ----------

export interface OllamaChatSettings {
  model: string;
  skill: SkillName | null;
  messages: { role: "user" | "assistant"; content: string }[];
  ctx: ToolContext;
  search: KnowledgeSearch;
  maxTurns?: number;
  onText?: (delta: string) => void;
  signal?: AbortSignal;
  fetchFn?: OllamaFetch;
}

const LOOP_LIMIT_NOTE = "\n\n[Jag hann inte slutföra alla steg. Fråga igen om du vill att jag fortsätter.]";

export async function runOllamaChat(s: OllamaChatSettings): Promise<ChatResult> {
  const fetchFn = s.fetchFn ?? defaultFetch;
  const lastUser = s.messages[s.messages.length - 1]?.content ?? "";
  const messages: OllamaMessage[] = [
    { role: "system", content: systemText(s.skill, s.ctx.profile, s.search, lastUser) },
    ...s.messages.map((m) => ({ role: m.role, content: m.content })),
  ];
  const state: ToolState = emptyToolState();
  const maxTurns = s.maxTurns ?? 4;
  let useTools = true;
  let text = "";
  const finish = (stopReason: string): ChatResult => ({ text, stopReason, sources: state.sources, proposals: state.proposals });

  for (let turn = 0; turn < maxTurns; turn++) {
    if (s.signal?.aborted) return finish("aborted");
    let data: OllamaResponse;
    try {
      data = await callOllama(fetchFn, { model: s.model, messages, ...(useTools ? { tools: OLLAMA_TOOLS } : {}) }, s.signal);
    } catch (e) {
      // Vissa modeller kan inte använda verktyg. Då svarar de utan verktyg (kunskapsutdragen finns redan i prompten).
      if (useTools && e instanceof OllamaError && e.status === 400 && /tools/i.test(e.message)) {
        useTools = false;
        turn--;
        continue;
      }
      throw e;
    }
    const content = data.message?.content ?? "";
    const calls = data.message?.tool_calls ?? [];
    if (content) {
      const delta = text && !text.endsWith("\n") ? `\n\n${content}` : content;
      text += delta;
      s.onText?.(delta);
    }
    if (calls.length === 0) return finish(data.done_reason === "length" ? "max_tokens" : "end_turn");

    messages.push({ role: "assistant", content, tool_calls: calls });
    for (const call of calls) {
      const args = typeof call.function.arguments === "string" ? safeJson(call.function.arguments) : call.function.arguments;
      const r = executeTool(call.function.name, args ?? {}, s.ctx, s.search, state);
      messages.push({ role: "tool", tool_name: call.function.name, content: r.isError ? `Fel: ${r.content}` : r.content });
    }
  }
  text += LOOP_LIMIT_NOTE;
  s.onText?.(LOOP_LIMIT_NOTE);
  return finish("tool_loop_limit");
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

// ---------- Strukturerad utdata ----------

export interface OllamaStructuredSettings {
  model: string;
  skill: SkillName | null;
  task: string;
  input: unknown;
  schema: JsonSchema;
  ctx: ToolContext;
  search?: KnowledgeSearch;
  signal?: AbortSignal;
  fetchFn?: OllamaFetch;
}

export async function runOllamaStructured(s: OllamaStructuredSettings): Promise<StructuredResult> {
  const search = s.search ?? getKnowledge().search;
  const task = STRUCTURED_TASKS[s.task];
  const instruktion = task ? task.instruktion : s.task;
  const split = splitImages(s.task, s.input);
  if ("error" in split) return { ok: false, code: "bad_request", message: split.error };
  const inputText = stableStringify(split.rest);
  const hits = search.search(`${instruktion} ${inputText.slice(0, 500)}`, 5);
  const gruppdata = stableStringify({ karta: s.ctx.map, plan: s.ctx.plan, quests: s.ctx.quests });
  const userText = [
    split.images.length > 0 ? `${split.images.length} bild(er) bifogas. Beskriv bara det du ser.` : "",
    `Uppgift: ${instruktion}`,
    `Indata (JSON):\n${inputText}`,
    `Gruppens övriga data (JSON):\n${gruppdata}`,
    `Relevanta utdrag ur kunskapsbasen:\n${hits.length ? hits.map((h) => formatChunk(h.chunk)).join("\n\n") : "Inget hittades i kunskapsbasen"}`,
    "Svara bara med JSON enligt schemat.",
  ]
    .filter(Boolean)
    .join("\n\n");

  let data: OllamaResponse;
  try {
    data = await callOllama(
      s.fetchFn ?? defaultFetch,
      {
        model: s.model,
        format: s.schema,
        messages: [
          { role: "system", content: buildSystem({ skill: s.skill, profile: s.ctx.profile, chunks: [] }).map((b) => b.text).join("\n\n") },
          { role: "user", content: userText, ...(split.images.length > 0 ? { images: split.images.map((i) => i.data) } : {}) },
        ],
      },
      s.signal,
    );
  } catch (e) {
    if (split.images.length > 0 && e instanceof OllamaError && e.status !== 0) {
      return { ok: false, code: "api_error", message: "Den lokala AI:n kan inte läsa bilder. Bildanalysen kräver internet (Gemini), eller en lokal modell som kan läsa bilder." };
    }
    throw e;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(data.message?.content ?? "");
  } catch {
    return { ok: false, code: "api_error", message: "Den lokala AI:n gav ett svar som inte gick att läsa. Försök igen." };
  }
  if (validate(s.schema, parsed).length > 0) {
    return { ok: false, code: "api_error", message: "Den lokala AI:ns svar hade fel format. Försök igen." };
  }
  return { ok: true, data: parsed, sources: hits.map((h) => toSource(h.chunk)) };
}

