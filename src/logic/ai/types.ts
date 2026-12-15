// Shared types for the AI adapters (one interface for all modes).
import type { AppState } from "../../types";

/** "none" = no AI is connected. The app then says so; it never makes up answers. */
export type AiMode = "none" | "ollama" | "server";

/** A source shown under an AI answer. Covers both local knowledge entries and backend sources. */
export type AiSource = { label: string; url?: string };

/** Backend source format (/api/chat, /api/structured). */
export type BackendSource = {
  source: "MCF" | "Ready Together";
  section: string;
  path: string | null;
  readDate: string;
  kind: "källtext" | "sammanfattning";
};

export type ProposalTool = "uppdatera_profil" | "uppdatera_plan" | "skapa_quest";

/**
 * Proposal from the AI, same format as the backend sends (server/tools.ts).
 * uppdatera_*: input = { andringar: object }. skapa_quest: input = { titel, beskrivning, kalla, kopplad_brist }.
 * Nothing is applied until the user approves. Ids ("forslag-1") restart for every answer.
 */
export type AiProposal = {
  id: string;
  tool: ProposalTool;
  input: Record<string, unknown>;
};

export type AiErrorCode = "no_key" | "refusal" | "api_error" | "bad_request" | "network";

/** Thrown by adapters. "refusal" is shown as-is; everything else is shown as an error message. */
export class AiError extends Error {
  code: AiErrorCode;
  constructor(code: AiErrorCode, message: string) {
    super(message);
    this.name = "AiError";
    this.code = code;
  }
}

export type AiChatTurn = { role: "user" | "assistant"; text: string };

export type AiRequest = {
  question: string;
  /** Earlier turns, oldest first (without the new question). */
  history: AiChatTurn[];
  state: AppState;
  skill?: string | null;
};

export type AiAnswer = {
  text: string;
  sources: AiSource[];
  proposals: AiProposal[];
  /** "ai" = from a language model, "error" = the AI could not answer (the text says why). */
  origin: "ai" | "error";
  /** Swedish notice shown above the answer, e.g. when a fallback was used. */
  note?: string;
  /** True when the model refused; the text is then the backend's message, not an answer. */
  refusal?: boolean;
};

export type StructuredResult = { data: unknown; sources: AiSource[] };

export type AiAdapter = {
  mode: AiMode;
  /** Short Swedish label for the mode, e.g. "Ollama". */
  label: string;
  /** onText receives the full text so far each time more text arrives. Throws AiError on failure. */
  chat(req: AiRequest, onText: (textSoFar: string) => void): Promise<AiAnswer>;
  /** Structured data (profile, plan, quests ...). Returns null when the mode does not support it. */
  structured(task: string, skill: string | null, input: unknown, context: unknown): Promise<StructuredResult | null>;
};
