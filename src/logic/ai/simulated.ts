import { ensureShelterSet } from "../shelterClient";
import { simulatedAnswer } from "../simulatedGuide";
import { knowledgeToSource } from "./labels";
import type { AiAdapter, AiAnswer, AiRequest } from "./types";

/** Rule-based answer (the default mode; needs no AI service). Shelter data is fetched from MCF, so the network is used for that. */
export function simulatedChat(req: AiRequest): AiAnswer {
  const a = simulatedAnswer(req.state, req.question);
  return { text: a.text, sources: a.sources.map(knowledgeToSource), proposals: [], origin: "simulated" };
}

export const simulatedAdapter: AiAdapter = {
  mode: "simulated",
  label: "Simulerad AI",
  async chat(req, onText) {
    // Shelter questions use real MCF data when places have been chosen on the map (never throws).
    await ensureShelterSet(req.state);
    const answer = simulatedChat(req);
    onText(answer.text);
    return answer;
  },
  async structured() {
    return null;
  },
};
