// Household targets: layer 1 (base value from code) and the active value
// after AI/user overrides (spec section 5).
import { TARGETS } from "../config";
import type { ActiveTarget, AppState, BaseTarget, TargetId } from "../types";

export const TARGET_IDS: TargetId[] = ["water", "food", "cash", "medicine"];

export const TARGET_LABELS: Record<TargetId, string> = {
  water: "Vatten",
  food: "Mat",
  cash: "Kontanter",
  medicine: "Medicin",
};

export function getBaseTarget(state: AppState, id: TargetId): BaseTarget | null {
  const { adults, children, prescriptionMedicine } = state.household;
  const people = adults + children;

  switch (id) {
    case "water": {
      const t = TARGETS.water;
      return {
        value: people * t.litersPerPersonPerDayMin * t.days,
        unit: "liter",
        min: people * t.litersPerPersonPerDayMin * t.days,
        max: Math.round(people * t.litersPerPersonPerDayMax * t.days * t.extraFactorMax),
        sourceLabel: "MCF: 3–5 liter per person och dygn",
      };
    }
    case "food":
      return {
        value: TARGETS.food.baseDays,
        unit: "dagar",
        min: TARGETS.food.baseDays,
        max: TARGETS.food.maxDays,
        sourceLabel: "MCF: mat för minst en vecka",
      };
    case "cash": {
      const t = TARGETS.cash;
      return {
        value: adults * t.perAdult,
        unit: "kr",
        min: adults * t.perAdultMin,
        max: adults * t.perAdultMax,
        sourceLabel: "Riksbanken, via MCF",
      };
    }
    case "medicine":
      if (!prescriptionMedicine) return null;
      return {
        value: TARGETS.medicine.baseDays,
        unit: "dagar",
        min: TARGETS.medicine.baseDays,
        max: TARGETS.medicine.maxDays,
        sourceLabel: "Socialstyrelsen, via MCF",
      };
  }
}

/** The value that counts: the user's/AI's override if there is one, otherwise the base value. */
export function getActiveTarget(state: AppState, id: TargetId): ActiveTarget | null {
  const base = getBaseTarget(state, id);
  if (!base) return null;
  const override = state.targetOverrides[id];
  if (override) return { value: override.value, source: override.source, reason: override.reason };
  return { value: base.value, source: "mcf" };
}

export function formatAmount(value: number, unit: string): string {
  return `${value.toLocaleString("sv-SE")} ${unit}`;
}

/** Housing type for AI prompts and summaries. Says "okänd" until the user has chosen, so the default is never presented as fact. */
export function housingText(h: Pick<AppState["household"], "housingType" | "housingKnown">): string {
  return h.housingKnown ? h.housingType : "bostadstyp okänd";
}
