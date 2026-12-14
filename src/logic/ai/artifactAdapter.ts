// OTESTAT: Claude via `window.claude` (when the prototype runs as a Claude artifact).
// No artifact environment was available during development, so this mode has never been run.
// It is only offered when `window.claude.complete` exists at runtime.
import { AiError, type AiAdapter } from "./types";
import { knowledgeToSource } from "./labels";
import { buildLocalMessages } from "./ollamaAdapter";

declare global {
  interface Window {
    /** Present only inside a Claude artifact. Shape assumed (untested). */
    claude?: { complete?: (prompt: string) => Promise<string> };
  }
}

export function isArtifactAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.claude?.complete === "function";
}

export const artifactAdapter: AiAdapter = {
  mode: "artifact",
  label: "Claude i artifact (otestat)",
  async chat(req, onText) {
    if (!isArtifactAvailable()) throw new AiError("api_error", "window.claude saknas");
    const { messages, sources } = buildLocalMessages(req);
    // window.claude.complete takes one prompt string, so the messages are joined into one.
    const prompt = messages.map((m) => (m.role === "system" ? m.content : `${m.role === "user" ? "Användare" : "Guide"}: ${m.content}`)).join("\n\n");
    try {
      const text = (await window.claude!.complete!(prompt)).trim();
      if (!text) throw new Error("Tomt svar");
      onText(text);
      return { text, sources: sources.map(knowledgeToSource), proposals: [], origin: "ai" };
    } catch (e) {
      throw new AiError("api_error", e instanceof Error ? e.message : "Claude i artifact svarade inte");
    }
  },
  async structured() {
    return null;
  },
};
