// Asks the chosen AI. If it fails, the user gets a clear error message, never a made-up answer.
import { AiError, type AiAdapter, type AiAnswer, type AiRequest } from "./types";

/** Shown when no AI is connected. */
export const NO_AI_TEXT =
  "Ingen AI är ansluten. Starta servern med en API-nyckel (se README) eller starta Ollama, och tryck på Leta efter AI igen.";

/** The adapter used when no AI is available. Every call fails with NO_AI_TEXT. */
export const noAiAdapter: AiAdapter = {
  mode: "none",
  label: "Ingen AI",
  async chat() {
    throw new AiError("no_key", NO_AI_TEXT);
  },
  async structured() {
    return null;
  },
};

/** Shown when the connection failed or timed out. Never the raw technical message (persona test 2026-12-17). */
export const AI_SLOW_TEXT = "AI:n hann inte svara just nu. Försök igen om en stund.";

/**
 * Text for a failed call, in plain Swedish. The server's own Swedish messages are kept (e.g. "Gratiskvoten är slut"),
 * but network errors and browser errors ("signal is aborted without reason") are replaced. `_label` is kept for callers.
 */
export function errorText(_label: string, e: unknown): string {
  if (e instanceof AiError && e.code === "no_key") return e.message;
  if (!(e instanceof AiError) || e.code === "network" || !e.message) return AI_SLOW_TEXT;
  return `AI:n kunde inte svara just nu: ${e.message}`;
}

/**
 * Asks the adapter. On refusal the backend's own message is returned (no invented answer).
 * On any other failure an error answer is returned (origin "error"), which is not sent back to the AI as history.
 */
export async function chatSafely(adapter: AiAdapter, req: AiRequest, onText: (textSoFar: string) => void): Promise<AiAnswer> {
  try {
    return await adapter.chat(req, onText);
  } catch (e) {
    if (e instanceof AiError && e.code === "refusal") {
      return { text: e.message, sources: [], proposals: [], origin: "ai", refusal: true };
    }
    return { text: errorText(adapter.label, e), sources: [], proposals: [], origin: "error" };
  }
}
