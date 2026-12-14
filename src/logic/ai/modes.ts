// Mode choice: which modes are available, which one the user picked, and the badge text.
import type { AiMode } from "./types";

/** Own localStorage key – the choice is not part of AppState. */
export const AI_MODE_STORAGE_KEY = "nara-ai-mode";

export const ALL_MODES: AiMode[] = ["simulated", "ollama", "claude", "artifact"];

export type Availability = Record<AiMode, boolean>;

export type ModeDetails = { ollamaModel: string | null; claudeModel: string | null };

/** The chosen mode if it is available, otherwise simulated. */
export function resolveMode(chosen: AiMode | null, available: Availability): AiMode {
  return chosen && available[chosen] ? chosen : "simulated";
}

export function availableModes(available: Availability): AiMode[] {
  return ALL_MODES.filter((m) => m === "simulated" || available[m]);
}

export function modeLabel(mode: AiMode, details: ModeDetails): string {
  switch (mode) {
    case "simulated":
      return "Simulerad AI";
    case "ollama":
      return `Ollama: ${details.ollamaModel ?? "okänd modell"} (lokal)`;
    case "claude":
      return `Claude: ${details.claudeModel ?? "okänd modell"} (via server)`;
    case "artifact":
      return "Claude i artifact (otestat)";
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
