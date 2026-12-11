// Minimal Ollama client, called directly from the browser (no backend).
import {
  OLLAMA_ANSWER_TIMEOUT_MS,
  OLLAMA_CHECK_TIMEOUT_MS,
  OLLAMA_MODEL,
  OLLAMA_STREAM_IDLE_TIMEOUT_MS,
  OLLAMA_URL,
} from "../config";

export type OllamaMessage = { role: "system" | "user" | "assistant"; content: string };

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Returns the model to use, or null if Ollama is not reachable or has no models. */
export async function checkOllama(): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(`${OLLAMA_URL}/api/tags`, {}, OLLAMA_CHECK_TIMEOUT_MS);
    if (!res.ok) return null;
    const data = (await res.json()) as { models?: { name: string }[] };
    const names = (data.models ?? []).map((m) => m.name);
    if (names.length === 0) return null;
    return names.includes(OLLAMA_MODEL) ? OLLAMA_MODEL : names[0];
  } catch {
    return null;
  }
}

/** One non-streaming chat call. `format` can be "json" or a JSON schema. Throws on failure. */
export async function ollamaChat(
  model: string,
  messages: OllamaMessage[],
  options: { format?: unknown; temperature?: number } = {},
): Promise<string> {
  const res = await fetchWithTimeout(
    `${OLLAMA_URL}/api/chat`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        think: false, // skip "thinking" on models that support it: faster answers
        format: options.format,
        options: { temperature: options.temperature ?? 0.3 },
      }),
    },
    OLLAMA_ANSWER_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`Ollama svarade ${res.status}`);
  const data = (await res.json()) as { message?: { content?: string } };
  const content = data.message?.content?.trim();
  if (!content) throw new Error("Tomt svar från Ollama");
  return content;
}

/**
 * Streaming chat call: calls onText with the text so far as tokens arrive,
 * so the user sees the answer being written. Returns the full text. Throws on failure.
 */
export async function ollamaChatStream(
  model: string,
  messages: OllamaMessage[],
  onText: (textSoFar: string) => void,
): Promise<string> {
  // Idle timeout: abort only if nothing new arrives for a while (slow models may take minutes in total).
  const controller = new AbortController();
  let timer = setTimeout(() => controller.abort(), OLLAMA_ANSWER_TIMEOUT_MS);
  const resetTimer = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), ms);
  };
  try {
    const res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages, stream: true, think: false, options: { temperature: 0.3 } }),
      signal: controller.signal,
    });
    if (!res.ok || !res.body) throw new Error(`Ollama svarade ${res.status}`);

    // The response is newline-delimited JSON: one object per chunk.
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let text = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      resetTimer(OLLAMA_STREAM_IDLE_TIMEOUT_MS);
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const chunk = JSON.parse(line) as { message?: { content?: string }; error?: string };
        if (chunk.error) throw new Error(chunk.error);
        text += chunk.message?.content ?? "";
        onText(text);
      }
    }
    if (!text.trim()) throw new Error("Tomt svar från Ollama");
    return text.trim();
  } finally {
    clearTimeout(timer);
  }
}
