// Local LLM via the existing Ollama client. Streaming and prompts are unchanged from before.
import { buildContext, pickKnowledge, SYSTEM_PROMPT } from "../aiContext";
import { ollamaChatStream, type OllamaMessage } from "../ollama";
import { AiError, type AiAdapter, type AiRequest } from "./types";
import { knowledgeToSource } from "./labels";

const HISTORY_TURNS = 6;

/** The chat messages sent to a local model (also reused by the artifact adapter). */
export function buildLocalMessages(req: AiRequest): { messages: OllamaMessage[]; sources: ReturnType<typeof pickKnowledge> } {
  const sources = pickKnowledge(req.state, req.question);
  const messages: OllamaMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "system", content: `KONTEXT:\n${buildContext(req.state, sources)}` },
    ...req.history.slice(-HISTORY_TURNS).map((m) => ({ role: m.role, content: m.text }) as OllamaMessage),
    { role: "user", content: req.question },
  ];
  return { messages, sources };
}

export function createOllamaAdapter(model: string): AiAdapter {
  return {
    mode: "ollama",
    label: `Ollama: ${model} (lokal)`,
    async chat(req, onText) {
      const { messages, sources } = buildLocalMessages(req);
      try {
        const text = await ollamaChatStream(model, messages, onText);
        return { text, sources: sources.map(knowledgeToSource), proposals: [], origin: "ai" };
      } catch (e) {
        throw new AiError("api_error", e instanceof Error ? e.message : "Ollama svarade inte");
      }
    },
    // Ollama suggestions (target, plan text) still use aiSuggest.ts directly.
    async structured() {
      return null;
    },
  };
}
