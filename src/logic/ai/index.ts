import { artifactAdapter } from "./artifactAdapter";
import { createClaudeAdapter } from "./claudeAdapter";
import { createOllamaAdapter } from "./ollamaAdapter";
import { simulatedAdapter } from "./simulated";
import type { AiAdapter, AiMode } from "./types";
import type { ModeDetails } from "./modes";

export type { AiAdapter, AiAnswer, AiMode, AiRequest, AiSource } from "./types";
export { chatWithFallback } from "./fallback";
export { checkClaude } from "./claudeAdapter";
export { isArtifactAvailable } from "./artifactAdapter";
export * from "./modes";

export function getAdapter(mode: AiMode, details: ModeDetails): AiAdapter {
  if (mode === "ollama" && details.ollamaModel) return createOllamaAdapter(details.ollamaModel);
  if (mode === "claude" && details.claudeModel) return createClaudeAdapter(details.claudeModel);
  if (mode === "artifact") return artifactAdapter;
  return simulatedAdapter;
}
