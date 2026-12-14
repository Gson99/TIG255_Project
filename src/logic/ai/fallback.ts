// Fallback: if a real AI mode fails, show the simulated answer with a clear notice.
import { simulatedChat } from "./simulated";
import { AiError, type AiAdapter, type AiAnswer, type AiRequest } from "./types";

const FAILED_NAMES = {
  simulated: "Simulerad AI",
  ollama: "Ollama",
  claude: "Claude",
  artifact: "Claude i artifact",
} as const;

export function fallbackNote(mode: AiAdapter["mode"]): string {
  return `${FAILED_NAMES[mode]} kunde inte nås – visar simulerat svar.`;
}

/**
 * Asks the adapter. On refusal the backend's own message is returned (no invented answer).
 * On any other failure the simulated answer is returned with a notice.
 */
export async function chatWithFallback(
  adapter: AiAdapter,
  req: AiRequest,
  onText: (textSoFar: string) => void,
): Promise<AiAnswer> {
  try {
    return await adapter.chat(req, onText);
  } catch (e) {
    if (adapter.mode === "simulated") throw e;
    if (e instanceof AiError && e.code === "refusal") {
      return { text: e.message, sources: [], proposals: [], origin: "ai", refusal: true };
    }
    return { ...simulatedChat(req), note: fallbackNote(adapter.mode) };
  }
}
