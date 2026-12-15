import path from "node:path";
import { fileURLToPath } from "node:url";

const serverDir = path.dirname(fileURLToPath(import.meta.url));

export const ROOT_DIR = path.resolve(serverDir, "..");
export const KNOWLEDGE_DIR = path.join(ROOT_DIR, "kunskapsbas");
export const AI_DIR = path.join(ROOT_DIR, "ai");

/** Gratisnivån i Gemini API. Flash-Lite har högst dagskvot bland de gratis modellerna. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_PORT = 8787;

/** AI:n är Gemini. Den lokala modellen (Llama via Ollama) är reserv när Gemini inte går att nå. */
export const PROVIDER_NAME = "Gemini";
export const KEY_VARIABLE = "GEMINI_API_KEY";

export function getModel(): string {
  return process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
}

/** Reservmodeller hos Gemini när huvudmodellen är överbelastad eller kvoten är slut. Kommaseparerad lista. */
export const DEFAULT_GEMINI_FALLBACK_MODELS = "gemini-3.1-flash-lite";

export function getFallbackModels(): string[] {
  const raw = process.env.GEMINI_FALLBACK_MODELS ?? DEFAULT_GEMINI_FALLBACK_MODELS;
  return raw.split(",").map((m) => m.trim()).filter(Boolean);
}

/** Nyckeln läses bara här i server/. Värdet loggas aldrig. */
export function getGeminiKey(): string | undefined {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || undefined;
}

export function hasApiKey(): boolean {
  return Boolean(getGeminiKey());
}

// ---------- Lokal reservmodell (Llama via Ollama) ----------

export const DEFAULT_LOCAL_MODEL = "llama3.2:3b";
export const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";

/** Den lokala modellen används när Gemini inte går att nå. Stängs av med LOCAL_FALLBACK=off. */
export function localFallbackEnabled(): boolean {
  return process.env.LOCAL_FALLBACK?.trim().toLowerCase() !== "off";
}

export function getOllamaUrl(): string {
  return (process.env.OLLAMA_URL || DEFAULT_OLLAMA_URL).replace(/\/+$/, "");
}

export function getLocalModel(): string {
  return process.env.OLLAMA_MODEL || DEFAULT_LOCAL_MODEL;
}

export function getPort(): number {
  const port = Number(process.env.PORT);
  return Number.isInteger(port) && port > 0 ? port : DEFAULT_PORT;
}

/** Servern binder som standard bara till loopback så att andra på nätverket inte kan använda API-nyckeln. */
export function getHost(): string {
  return process.env.HOST || "127.0.0.1";
}
