import { ArrowLeft, Printer } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useGroupShelters } from "../state/useGroupShelters";
import { formatAmount, getActiveTarget, getBaseTarget, TARGET_IDS, TARGET_LABELS } from "../logic/targets";
import { getGatheringPoint } from "../logic/community";
import { buildPrintData } from "../logic/printData";
import type { TargetSource } from "../types";

const SOURCE_TEXT: Record<TargetSource, string> = { mcf: "MCF", ai: "AI-förslag", user: "Eget värde" };

const CELL_INPUT = "w-full border-b border-ink/30 bg-transparent px-1 py-2 print:border-0";

/** Printable group plan – paper as backup (spec 7.5). */
export default function PrintPage({ onBack }: { onBack: () => void }) {
  const { state, update } = useApp();
  useGroupShelters(state, true); // fetches shelters for the group's places; the page updates when they arrive
  const data = buildPrintData(state);
  const gathering = getGatheringPoint(state);

  function setPhone(id: string, field: "name" | "phone", value: string) {
    update((s) => ({
      ...s,
      phoneBook: { ...s.phoneBook, [id]: { name: s.phoneBook[id]?.name ?? "", phone: s.phoneBook[id]?.phone ?? "", [field]: value } },
    }));
  }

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
      <p className="mt-2 rounded-lg bg-sand-100 p-2 text-sm print:border print:border-ink/30 print:bg-white">
        Varför på papper? {data.reasonForPaper}
      </p>

      <p className="mt-3 text-lg font-bold">{data.emergency.text}</p>

      <h2 className="print-h2">Viktiga telefonnummer</h2>
      <p className="mb-2 text-sm text-ink-soft print:hidden">
        Fyll i här eller för hand efter utskriften. Numren sparas bara på den här enheten och skickas aldrig till AI. Det är frivilligt att lämna sitt nummer (MCF).
      </p>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-ink/30">
            <th className="w-1/3 py-1">Vem</th>
            <th className="py-1">Namn</th>
            <th className="py-1">Telefon</th>
          </tr>
        </thead>
        <tbody>
          {data.phones.map((row) => (
            <tr key={row.id} className="h-10 border-b border-ink/20">
              <td>{row.label}</td>
              <td>
                <input
                  aria-label={`${row.label}, namn`}
                  value={row.name}
                  onChange={(e) => setPhone(row.id, "name", e.target.value)}
                  className={CELL_INPUT}
                />
              </td>
              <td>
                <input
                  aria-label={`${row.label}, telefon`}
                  type="tel"
                  value={row.phone}
                  onChange={(e) => setPhone(row.id, "phone", e.target.value)}
                  className={CELL_INPUT}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="print-h2">Vår plan</h2>
      <dl className="space-y-2 text-sm">
        {data.planLines.map((l) => (
          <div key={l.label}>
            <dt className="font-semibold">{l.label}</dt>
            <dd className="whitespace-pre-wrap">{l.text}</dd>
          </div>
        ))}
        <div>
          <dt className="font-semibold">Mötesplats efteråt</dt>
          <dd>{data.meetingPlace || "Inte bestämt"}</dd>
        </div>
        <div>
          <dt className="font-semibold">Reservmötesplats</dt>
          <dd>{data.backupPlace || "Inte bestämt"}</dd>
        </div>
      </dl>
      {data.undecided.length > 0 && (
        <p className="mt-2 text-sm text-ink-soft">Inte bestämt än: {data.undecided.join(", ")}.</p>
      )}
      {data.notes && (
        <>
          <h3 className="mt-3 font-semibold">Egna anteckningar</h3>
          <p className="mt-1 text-sm whitespace-pre-wrap">{data.notes}</p>
        </>
      )}

      <h2 className="print-h2">Närmaste skyddsrum</h2>
      <ul className="list-disc pl-5 text-sm">
        {data.shelters.map((s) => (
          <li key={s.from}>
            Närmast {s.from}: {s.name}, ungefär {s.meters} meter fågelvägen
          </li>
        ))}
      </ul>
      <p className="mt-1 text-sm">Du tillhör inget särskilt skyddsrum – gå till det som är närmast där du är.</p>
      <p className="mt-1 text-xs text-ink-soft">{data.shelterSource}</p>

      {gathering && (
        <>
          <h2 className="print-h2">Grannskapets samlingsplats</h2>
          <p className="text-sm">
            {gathering.name}. {gathering.description}
          </p>
        </>
      )}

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

      <p className="mt-8 border-t border-ink/30 pt-3 text-sm">{data.reasonForPaper}</p>
    </div>
  );
}
