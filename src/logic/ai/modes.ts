// Mode choice: which modes are available, which one the user picked, and the badge text.
import type { AiMode } from "./types";

/** Own localStorage key – the choice is not part of AppState. */
export const AI_MODE_STORAGE_KEY = "nara-ai-mode";

/** Real AI modes, in the order they are preferred when the user has not chosen one. */
export const ALL_MODES: AiMode[] = ["server", "ollama"];

export type Availability = Record<Exclude<AiMode, "none">, boolean>;

/** serverName: the server's AI provider ("Gemini", or "Llama (lokal)" when only the local model is running). */
export type ModeDetails = { ollamaModel: string | null; serverModel: string | null; serverName?: string };

/** Company behind the server's AI, for consent texts. */
export function providerCompany(serverName: string): string {
  return serverName === "Gemini" ? "Google" : serverName;
}

/**
 * Extra privacy note for the provider, or null. Gemini runs on Google's free tier, where Google may use
 * what is sent to improve its products (Google's pricing page, read 2026-12-15).
 */
export function providerDataNote(serverName: string): string | null {
  return serverName === "Gemini"
    ? "Appen använder Geminis gratisnivå. Där får Google använda det som skickas för att förbättra sina produkter. Skicka därför inga uppgifter du inte vill dela."
    : null;
}

/** The chosen mode if it is available, otherwise the first available one, otherwise "none" (no AI). */
export function resolveMode(chosen: AiMode | null, available: Availability): AiMode {
  if (chosen && chosen !== "none" && available[chosen]) return chosen;
  return availableModes(available)[0] ?? "none";
}

export function availableModes(available: Availability): AiMode[] {
  return ALL_MODES.filter((m) => m !== "none" && available[m]);
}

export function modeLabel(mode: AiMode, details: ModeDetails): string {
  switch (mode) {
    case "none":
      return "Ingen AI ansluten";
    case "ollama":
      return `Ollama: ${details.ollamaModel ?? "okänd modell"} (lokal)`;
    case "server":
      return `${details.serverName ?? "Gemini"}: ${details.serverModel ?? "okänd modell"} (via server)`;
  }
}

function isMode(value: unknown): value is AiMode {
  return ALL_MODES.includes(value as AiMode);
}

export function loadChosenMode(): AiMode | null {
  try {
    const v = localStorage.getItem(AI_MODE_STORAGE_KEY);
    return isMode(v) ? v : null;
  } catch {
    return null;
  }
}

export function saveChosenMode(mode: AiMode): void {
  try {
    localStorage.setItem(AI_MODE_STORAGE_KEY, mode);
  } catch {
    // storage unavailable – the choice just lasts for this session
  }
}
