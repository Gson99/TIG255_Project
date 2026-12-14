import { topGaps } from "../logic/analysis";
import { useApp } from "../state/AppStateContext";
import GapCard from "./GapCard";

/** The three most important gaps, shown after the interview (spec 6). Calculated by the app from MCF figures. */
export default function TopGaps() {
  const { state } = useApp();
  const gaps = topGaps(state, 3);

  return (
    <div className="space-y-3">
      <p className="text-ink-soft">
        Det här är de viktigaste sakerna just nu, räknade av appen enligt MCF:s råd (ingen AI). Tryck på Varför? för uträkningen och källan.
      </p>
      {gaps.length === 0 ? (
        <p className="rounded-2xl bg-forest-50 p-4 text-forest-900">Inga brister hittades i målen för vatten, mat, kontanter och medicin. Bra jobbat.</p>
      ) : (
        gaps.map((g, i) => <GapCard key={g.id} gap={g} origin="rules" rank={i + 1} />)
      )}
    </div>
  );
}
