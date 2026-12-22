// The server's AI (Gemini, with a local Llama model as backup) via our own backend (/api/...). The browser never holds an API key.
import { normalizeProposals } from "../proposals";
import { ensureShelterSetWithin } from "../shelterClient";
import { buildServerContext } from "./context";
import { parseSseBuffer, type SseEvent } from "./sse";
import { backendSourceToSource, uniqueSources } from "./labels";
import { AiError, type AiAdapter, type AiAnswer, type AiErrorCode, type BackendSource } from "./types";

export { buildServerContext };

const STATUS_TIMEOUT_MS = 2500;
const CHAT_IDLE_TIMEOUT_MS = 60000;
/** Whole structured request (images can take a while). */
const STRUCTURED_TIMEOUT_MS = 180000;
const HISTORY_TURNS = 10;

/** `available`: the server's AI can answer. `name` is the provider, e.g. "Gemini" or "Llama (lokal)". */
export type ServerStatus = { available: boolean; model: string; name?: string; reason: string | null };

export type ServerAi = { model: string; name: string };

/** Model and provider name if the backend's AI is available, otherwise null. */
export async function checkServerAi(): Promise<ServerAi | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STATUS_TIMEOUT_MS);
  try {
    const res = await fetch("/api/status", { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<ServerStatus>;
    if (data.available !== true || typeof data.model !== "string") return null;
    return { model: data.model, name: typeof data.name === "string" && data.name ? data.name : "Gemini" };
  } catch {
    return null; // backend not running, or not JSON
  } finally {
    clearTimeout(timer);
  }
}

type DonePayload = {
  text?: string;
  sources?: BackendSource[];
  stopReason?: string;
  proposals?: unknown;
  /** Which AI answered, e.g. "Gemini" or "Llama (lokal)". */
  provider?: string;
};

const KNOWN_CODES: AiErrorCode[] = ["no_key", "refusal", "api_error", "bad_request"];

function toErrorCode(code: unknown): AiErrorCode {
  return KNOWN_CODES.includes(code as AiErrorCode) ? (code as AiErrorCode) : "api_error";
}

/**
 * Applies one SSE event to the running state. Pure (no I/O) so it can be tested.
 * Throws AiError for `error` events.
 */
export type SseState = { text: string; done: DonePayload | null; note?: string };

export function applySseEvent(acc: SseState, ev: SseEvent): SseState {
  let data: unknown;
  try {
    data = JSON.parse(ev.data);
  } catch {
    return acc; // ignore malformed frames
  }
  const obj = (data ?? {}) as Record<string, unknown>;
  if (ev.event === "text") {
    return { ...acc, text: acc.text + (typeof obj.delta === "string" ? obj.delta : "") };
  }
  if (ev.event === "done") return { ...acc, done: obj as DonePayload };
  if (ev.event === "provider") {
    // The cloud AI could not be reached: the local model answers. Shown as a notice above the answer.
    return { ...acc, note: typeof obj.note === "string" && obj.note ? obj.note : acc.note };
  }
  if (ev.event === "error") {
    throw new AiError(toErrorCode(obj.code), typeof obj.message === "string" ? obj.message : "Okänt fel från servern");
  }
  return acc;
}

/** Turns the final state of a stream into an answer. */
export function finishServerAnswer(acc: SseState): AiAnswer {
  const done = acc.done;
  if (!done && !acc.text.trim()) throw new AiError("api_error", "Tomt svar från servern");
  if (done?.stopReason === "refusal") {
    throw new AiError("refusal", done.text?.trim() || "AI:n kan inte svara på den frågan.");
  }
  const text = (done?.text ?? acc.text).trim();
  if (!text) throw new AiError("api_error", "Tomt svar från servern");
  return {
    text,
    sources: uniqueSources((done?.sources ?? []).map(backendSourceToSource)),
    proposals: normalizeProposals(done?.proposals),
    origin: "ai",
    ...(acc.note ? { note: acc.note } : {}),
  };
}

async function errorFromResponse(res: Response): Promise<AiError> {
  try {
    const body = (await res.json()) as { code?: unknown; message?: unknown };
    return new AiError(toErrorCode(body.code), typeof body.message === "string" ? body.message : `Servern svarade ${res.status}`);
  } catch {
    return new AiError("api_error", `Servern svarade ${res.status}`);
  }
}

/** serverName: the server's AI provider ("Gemini", or "Llama (lokal)"). */
export function createServerAdapter(_model: string, serverName = "Gemini"): AiAdapter {
  return {
    mode: "server",
    label: serverName,
    async chat(req, onText) {
      const messages = [
        ...req.history.slice(-HISTORY_TURNS).map((m) => ({ role: m.role, content: m.text })),
        { role: "user" as const, content: req.question },
      ];
      // Nearest shelters per place go into the map context. Waits at most a few seconds, never throws.
      const shelters = await ensureShelterSetWithin(req.state);
      const controller = new AbortController();
      let timer = setTimeout(() => controller.abort(), CHAT_IDLE_TIMEOUT_MS);
      try {
        let res: Response;
        try {
          res = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages, skill: req.skill ?? null, context: buildServerContext(req.state, req.skill, { sheltersTimedOut: shelters.timedOut }) }),
            signal: controller.signal,
          });
        } catch {
          throw new AiError("network", "Servern kunde inte nås");
        }
        // Errors before the stream starts (e.g. 400/413) come as plain JSON {ok:false, code, message}.
        const contentType = res.headers.get("content-type") ?? "";
        if (!res.ok || !res.body || contentType.includes("application/json")) throw await errorFromResponse(res);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let acc: SseState = { text: "", done: null };
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            clearTimeout(timer);
            timer = setTimeout(() => controller.abort(), CHAT_IDLE_TIMEOUT_MS);
            buffer += decoder.decode(value, { stream: true });
            const parsed = parseSseBuffer(buffer);
            buffer = parsed.rest;
            for (const ev of parsed.events) {
              const before = acc.text;
              acc = applySseEvent(acc, ev);
              if (acc.text !== before) onText(acc.text);
            }
          }
          // Flush a final event that lacked the closing blank line.
          for (const ev of parseSseBuffer(buffer + "\n\n").events) acc = applySseEvent(acc, ev);
        } catch (e) {
          if (e instanceof AiError) throw e;
          throw new AiError("network", "Anslutningen till servern bröts");
        }
        return finishServerAnswer(acc);
      } finally {
        clearTimeout(timer);
      }
    },

    async structured(task, skill, input, context) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), STRUCTURED_TIMEOUT_MS);
      try {
        let res: Response;
        try {
          res = await fetch("/api/structured", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ task, skill, input, context }),
            signal: controller.signal,
          });
        } catch {
          throw new AiError("network", controller.signal.aborted ? "Servern svarade inte i tid" : "Servern kunde inte nås");
        }
        if (!res.ok) throw await errorFromResponse(res);
        let body: { ok: true; data: unknown; sources?: BackendSource[] } | { ok: false; code?: unknown; message?: unknown };
        try {
          body = (await res.json()) as typeof body;
        } catch {
          throw new AiError(controller.signal.aborted ? "network" : "api_error", controller.signal.aborted ? "Servern svarade inte i tid" : "Servern gav ett svar som inte gick att läsa");
        }
        if (!body.ok) throw new AiError(toErrorCode(body.code), typeof body.message === "string" ? body.message : "Servern kunde inte svara");
        return { data: body.data, sources: uniqueSources((body.sources ?? []).map(backendSourceToSource)) };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
