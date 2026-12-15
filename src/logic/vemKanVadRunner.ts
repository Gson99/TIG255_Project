// Runs "vem-kan-vad" in server mode and falls back to the rule-based summary with a notice
// (same pattern as exerciseRunner.ts). Nothing is sent when no server AI is connected.
import type { AppState } from "../types";
import { buildServerContext } from "./ai/context";
import { AiError, type AiAdapter, type AiSource } from "./ai/types";
import { parseAiVemKanVad, sanitizeAiVemKanVad, toAiVemKanVad, type AiVemKanVad } from "./vemKanVad";

const FALLBACK = "visar appens egen sammanställning i stället.";

export type VemKanVadResult = {
  /** null = show the app's own summary (see note). */
  result: AiVemKanVad | null;
  sources: AiSource[];
  note?: string;
};

function notice(e: unknown): string {
  const why = e instanceof AiError && e.code === "refusal" ? `${e.message} Nu ${FALLBACK}` : `AI:n kunde inte nås – ${FALLBACK}`;
  return why.charAt(0).toUpperCase() + why.slice(1);
}

/** Asks the AI (task "vem-kan-vad", skill vem-kan-vad). Only members who said "ja" bring their skills and things. */
export async function runAiVemKanVad(adapter: AiAdapter, state: AppState): Promise<VemKanVadResult> {
  try {
    const res = await adapter.structured(
      "vem-kan-vad",
      "vem-kan-vad",
      {
        uppgift:
          "Sammanställ vilka kunskaper och saker gruppen har och saknar. Föreslå ett schema som fördelar uppgifterna jämnt så att ingen blir utbränd, och en daglig koll vid fast tid för dem som behöver extra stöd. Använd bara det som står i indata. Lämna fält tomma i stället för att gissa.",
        ...toAiVemKanVad(state),
      },
      buildServerContext(state, "vem-kan-vad"),
    );
    if (!res) return { result: null, sources: [] };
    const parsed = parseAiVemKanVad(res.data);
    if (!parsed) return { result: null, sources: [], note: `AI:ns svar hade fel format – ${FALLBACK}` };
    return { result: sanitizeAiVemKanVad(parsed, state), sources: res.sources };
  } catch (e) {
    return { result: null, sources: [], note: notice(e) };
  }
}
