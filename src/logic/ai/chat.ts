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

/** Text for a failed call, e.g. "Gemini kunde inte svara: Gratiskvoten är slut." */
export function errorText(label: string, e: unknown): string {
  if (e instanceof AiError && e.code === "no_key") return e.message;
  const why = e instanceof Error && e.message ? e.message : "okänt fel";
  return `${label} kunde inte svara just nu: ${why}`;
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
