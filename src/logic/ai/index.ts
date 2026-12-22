import { createServerAdapter } from "./serverAdapter";
import { createOllamaAdapter } from "./ollamaAdapter";
import { noAiAdapter } from "./chat";
import type { AiAdapter, AiMode } from "./types";
import type { ModeDetails } from "./modes";

export type { AiAdapter, AiAnswer, AiMode, AiRequest, AiSource } from "./types";
export { AI_SLOW_TEXT, chatSafely, errorText, NO_AI_TEXT, noAiAdapter } from "./chat";
export { checkServerAi } from "./serverAdapter";
export * from "./modes";

export function getAdapter(mode: AiMode, details: ModeDetails): AiAdapter {
  if (mode === "ollama" && details.ollamaModel) return createOllamaAdapter(details.ollamaModel);
  if (mode === "server" && details.serverModel) return createServerAdapter(details.serverModel, details.serverName);
  return noAiAdapter;
}
