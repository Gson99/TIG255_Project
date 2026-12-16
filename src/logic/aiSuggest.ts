// AI suggestions that could change data. They are never applied directly:
// the UI shows them in a suggestion card that the user must approve (spec 5.2, 7.4, 9.2).
import { knowledgeById } from "../data/knowledge";
import { PLAN_FIXED_LINE } from "../state/defaultState";
import type { AppState, BaseTarget, TargetId } from "../types";
import { getBaseTarget, housingText, TARGET_LABELS } from "./targets";
import { ollamaChat } from "./ollama";

const KNOWLEDGE_FOR_TARGET: Record<TargetId, string> = {
  water: "mcf-vatten",
  food: "mcf-mat",
  cash: "mcf-betalningar-kontakter",
  medicine: "mcf-medicin",
};

export type TargetSuggestion = { ok: true; value: number; reason: string } | { ok: false };

/** Checks the raw AI output in code: must parse, value in range, reason non-empty. */
export function validateTargetSuggestion(raw: string, base: Pick<BaseTarget, "min" | "max">): TargetSuggestion {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false };
  }
  if (typeof data !== "object" || data === null) return { ok: false };
  const { value, reason } = data as { value?: unknown; reason?: unknown };
  if (typeof value !== "number" || !Number.isFinite(value)) return { ok: false };
  if (value < base.min || value > base.max) return { ok: false };
  if (typeof reason !== "string" || reason.trim().length === 0) return { ok: false };
  return { ok: true, value: Math.round(value), reason: reason.trim() };
}

const TARGET_SCHEMA = {
  type: "object",
  properties: { value: { type: "number" }, reason: { type: "string" } },
  required: ["value", "reason"],
};

export async function suggestTarget(state: AppState, id: TargetId, model: string): Promise<TargetSuggestion> {
  const base = getBaseTarget(state, id);
  // Medicine is health information: never sent to AI without consent (spec 9).
  if (!base || (id === "medicine" && !state.consent.sensitive)) return { ok: false };
  const h = state.household;
  const entry = knowledgeById(KNOWLEDGE_FOR_TARGET[id]);

  const prompt = `Föreslå ett anpassat mål för "${TARGET_LABELS[id]}" för det här hushållet.
Hushåll: ${h.adults} vuxna, ${h.children} barn, ${housingText(h)}, husdjur: ${h.pets ? "ja" : "nej"}, ${state.consent.sensitive ? `receptbelagd medicin: ${h.prescriptionMedicine ? "ja" : "nej"}` : "receptbelagd medicin: uppgift saknas"}${h.privateWell ? ", egen brunn" : ""}.
Grundvärde enligt MCF: ${base.value} ${base.unit}.
Tillåtet intervall: ${base.min}–${base.max} ${base.unit}.
MCF-information: ${entry?.summary ?? ""}
Regler:
- Utgå från grundvärdet. Ändra bara om något konkret i hushållet motiverar det (till exempel husdjur, små barn, medicin eller egen brunn), och då måttligt.
- Övre gränsen är en spärr, inte ett mål. Föreslå inte den högsta tillåtna mängden utan mycket goda skäl.
- Motivera med hushållets faktiska egenskaper och MCF-informationen. Hitta inte på behov.
Svara endast med JSON: {"value": tal i ${base.unit}, "reason": "en eller två korta meningar på svenska om varför"}.`;

  try {
    const raw = await ollamaChat(
      model,
      [
        { role: "system", content: "Du hjälper hushåll i Sverige med hemberedskap. Svara bara med giltig JSON." },
        { role: "user", content: prompt },
      ],
      { format: TARGET_SCHEMA, temperature: 0.2 },
    );
    return validateTargetSuggestion(raw, base);
  } catch {
    return { ok: false };
  }
}

/** Removes the fixed MCF line if the AI repeats it (it is always shown separately and cannot be changed). */
export function cleanPlanSuggestion(raw: string): string {
  return raw
    .split("\n")
    .filter((line) => line.trim() !== PLAN_FIXED_LINE)
    .join("\n")
    .replace(/^```[a-z]*\n?|```$/g, "")
    .trim();
}

export async function suggestPlanText(notes: string, model: string): Promise<string | null> {
  const prompt = `Här är ett hushålls anteckningar till sin krisplan, under rubrikerna "Var samlas vi?", "Vem hämtar barnen?", "Var finns krislådan och viktiga papper?" och "Vem ringer vi?".
Skriv om anteckningarna till kort, enkel och tydlig svenska. Behåll rubrikerna och all information. Hitta inte på nya fakta, namn eller platser. Lämna en rubrik tom om det inte finns något under den.
Skriv inte med raden om flyglarm – den finns redan i planen och får inte ändras.
Svara bara med den omskrivna planen.

Anteckningar:
${notes}`;
  try {
    const raw = await ollamaChat(model, [{ role: "user", content: prompt }], { temperature: 0.2 });
    const cleaned = cleanPlanSuggestion(raw);
    return cleaned.length > 0 ? cleaned : null;
  } catch {
    return null;
  }
}
