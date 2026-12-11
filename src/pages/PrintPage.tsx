import { ArrowLeft, Printer } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { formatAmount, getActiveTarget, getBaseTarget, TARGET_IDS, TARGET_LABELS } from "../logic/targets";
import { getMyNearestShelters } from "../logic/shelters";
import { getGatheringPoint } from "../logic/community";
import { PLAN_FIXED_LINE } from "../state/defaultState";
import type { TargetSource } from "../types";

const SOURCE_TEXT: Record<TargetSource, string> = { mcf: "MCF", ai: "AI-förslag", user: "Eget värde" };

const CONTACT_ROWS = ["Familj", "Anhöriga", "Grannar", "Sjukhus", "Kommun", "Räddningstjänst", "Elbolag"];

/** Printable household plan – paper as backup (spec 7.5). */
export default function PrintPage({ onBack }: { onBack: () => void }) {
  const { state } = useApp();
  const shelters = getMyNearestShelters(state.dayLocationId);
  const gathering = getGatheringPoint(state);

  return (
    <div className="bg-white px-5 py-6 print:p-0">
      <div className="mb-6 flex gap-2 print:hidden">
        <button type="button" onClick={onBack} className="btn-secondary">
          <ArrowLeft size={18} aria-hidden="true" /> Tillbaka
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-forest-600 px-4 font-semibold text-white"
        >
          <Printer size={18} aria-hidden="true" /> Skriv ut
        </button>
      </div>

      <h1 className="text-2xl font-bold">Vår beredskapsplan</h1>
      <p className="text-sm text-ink-soft">Utskriven från Nära. Alla platser är fiktiva demodata.</p>

      <h2 className="print-h2">Våra mål för en vecka</h2>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-ink/30">
            <th className="py-1">Vad</th>
            <th className="py-1">Mål</th>
            <th className="py-1">Källa</th>
          </tr>
        </thead>
        <tbody>
          {TARGET_IDS.map((id) => {
            const base = getBaseTarget(state, id);
            const active = getActiveTarget(state, id);
            if (!base || !active) return null;
            return (
              <tr key={id} className="border-b border-ink/10">
                <td className="py-1">{TARGET_LABELS[id]}</td>
                <td className="py-1">{formatAmount(active.value, base.unit)}</td>
                <td className="py-1">
                  {SOURCE_TEXT[active.source]}
                  {active.source === "mcf" && ` (${base.sourceLabel})`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <h2 className="print-h2">Närmaste skyddsrum</h2>
      <ul className="list-disc pl-5 text-sm">
        {shelters.map((s) => (
          <li key={s.from}>
            Närmast {s.from}: {s.shelter.name}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-sm">Du tillhör inget särskilt skyddsrum – gå till det som är närmast där du är.</p>

      {gathering && (
        <>
          <h2 className="print-h2">Grannskapets samlingsplats</h2>
          <p className="text-sm">
            {gathering.name}. {gathering.description}
          </p>
        </>
      )}

      <h2 className="print-h2">Vår plan</h2>
      <p className="font-semibold">{PLAN_FIXED_LINE}</p>
      <p className="mt-2 text-sm whitespace-pre-wrap">{state.householdPlan.trim()}</p>

      <h2 className="print-h2">Viktiga telefonnummer</h2>
      <p className="mb-2 text-sm text-ink-soft">Fyll i för hand. Nära sparar inga telefonnummer.</p>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-ink/30">
            <th className="w-1/3 py-1">Vem</th>
            <th className="py-1">Namn</th>
            <th className="py-1">Telefon</th>
          </tr>
        </thead>
        <tbody>
          {CONTACT_ROWS.map((row) => (
            <tr key={row} className="h-10 border-b border-ink/20">
              <td>{row}</td>
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-8 border-t border-ink/30 pt-3 text-sm">
        Mobilnät och internet kan sluta fungera i en kris. Förvara listan där alla i hushållet hittar den.
      </p>
    </div>
  );
}
