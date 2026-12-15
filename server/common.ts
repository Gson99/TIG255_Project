// Det som Gemini och den lokala modellen (Llama via Ollama) delar: resultattyper, felkoder och bildhantering.
import { checkImages, type HomeImage } from "../src/logic/homeImages";
import type { Source } from "./rag/types";
import type { Proposal } from "./tools";

export type ErrorCode = "no_key" | "refusal" | "api_error" | "bad_request";

export interface ApiFailure {
  code: ErrorCode;
  message: string;
}

export const REFUSAL_MESSAGE =
  "AI:n kunde inte svara på det här. Försök formulera frågan på ett annat sätt, eller sök information hos MCF eller Krisinformation.se.";

export interface ChatResult {
  text: string;
  stopReason: string;
  sources: Source[];
  proposals: Proposal[];
}

export type StructuredResult =
  | { ok: true; data: unknown; sources: Source[] }
  | { ok: false; code: ErrorCode; message: string };

/**
 * Plockar ut bilderna (fältet "bilder") ur indata. Bara uppgiften "bostad" tar emot bilder.
 * Bilddata hamnar aldrig i texten och loggas aldrig.
 */
export function splitImages(task: string, input: unknown): { rest: unknown; images: HomeImage[] } | { error: string } {
  if (typeof input !== "object" || input === null || Array.isArray(input) || !("bilder" in input)) {
    return { rest: input, images: [] };
  }
  const { bilder, ...rest } = input as Record<string, unknown>;
  if (task !== "bostad") return { error: "Den här uppgiften tar inte emot bilder." };
  const check = checkImages(bilder);
  if (!check.ok) return { error: check.message };
  return { rest, images: check.images };
}
