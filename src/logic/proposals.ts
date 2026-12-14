// Proposals from the AI (backend format, see server/tools.ts). Nothing happens until the user approves.
import type { AppState } from "../types";
import { addQuestOnce, questFromProposalInput } from "./customQuests";
import { applyPlanChanges } from "./plan";
import { applyProfileChanges } from "./profile";
import type { AiProposal, ProposalTool } from "./ai/types";

const TOOLS: ProposalTool[] = ["uppdatera_profil", "uppdatera_plan", "skapa_quest"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Keeps only well-formed proposals {id, tool, input}. Anything else from the server is ignored. */
export function normalizeProposals(raw: unknown): AiProposal[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((p) =>
    isRecord(p) && typeof p.id === "string" && TOOLS.includes(p.tool as ProposalTool) && isRecord(p.input)
      ? [{ id: p.id, tool: p.tool as ProposalTool, input: p.input }]
      : [],
  );
}

export type ProposalPreview = {
  /** Short heading in Swedish. */
  title: string;
  /** What will change, one line each. */
  lines: string[];
  /** Notes about what is left out (e.g. no consent). */
  ignored: string[];
  /** False if approving would change nothing. */
  canApply: boolean;
};

/** Applies the proposal to the state. Used both for the preview and for the real change. */
export function applyProposal(state: AppState, proposal: AiProposal): { state: AppState; lines: string[]; ignored: string[] } {
  switch (proposal.tool) {
    case "uppdatera_profil": {
      const r = applyProfileChanges(state, proposal.input.andringar);
      return { state: r.state, lines: r.applied, ignored: r.ignored };
    }
    case "skapa_quest": {
      const quest = questFromProposalInput(proposal.input);
      if (!quest) return { state, lines: [], ignored: ["Förslaget var ofullständigt."] };
      const customQuests = addQuestOnce(state.customQuests, quest);
      if (customQuests === state.customQuests) return { state, lines: [], ignored: ["Uppgiften finns redan."] };
      return { state: { ...state, customQuests }, lines: [quest.title], ignored: [] };
    }
    case "uppdatera_plan": {
      const r = applyPlanChanges(state, proposal.input.andringar);
      return { state: r.state, lines: r.applied, ignored: r.ignored };
    }
  }
}

export function previewProposal(state: AppState, proposal: AiProposal): ProposalPreview {
  const r = applyProposal(state, proposal);
  const title =
    proposal.tool === "skapa_quest" ? "Ny uppgift" : proposal.tool === "uppdatera_profil" ? "Ändringar i er profil" : "Ändringar i planen";
  return { title, lines: r.lines, ignored: r.ignored, canApply: r.lines.length > 0 };
}
