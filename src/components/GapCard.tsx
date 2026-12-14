import { Check, ListPlus } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { questIdForGap, type Gap } from "../logic/analysis";
import { addQuestOnce, questFromGap } from "../logic/customQuests";
import AiTag from "./ui/AiTag";
import SourceTag from "./ui/SourceTag";

type Props = {
  gap: Gap;
  /** Where the gap comes from: the app's own calculation or Claude. */
  origin: "rules" | "ai";
  /** Show the position (1, 2, 3 ...) in front of the title. */
  rank?: number;
};

function GapSourceTag({ source }: { source: Gap["source"] }) {
  if (source === "MCF") return <SourceTag source="mcf" />;
  if (source === "AI-förslag") return <AiTag label="AI-förslag" />;
  return (
    <span className="inline-block rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
      Ready Together
    </span>
  );
}

/** One gap in the home preparedness analysis, with "Varför?" and "Gör till uppgift". */
export default function GapCard({ gap, origin, rank }: Props) {
  const { state, update } = useApp();
  const questId = questIdForGap(gap.id);
  const added = state.customQuests.some((q) => q.id === questId);
  const done = state.completedQuestIds.includes(questId);

  return (
    <article className="rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg leading-snug font-semibold">
          {rank !== undefined && <span className="mr-2 text-forest-700">{rank}.</span>}
          {gap.title}
        </h3>
        <GapSourceTag source={gap.source} />
      </div>
      <p className="mt-1">{gap.description}</p>
      <p className="mt-1 text-sm text-ink-soft">
        <span className="font-medium">Så gör ni:</span> {gap.action}
      </p>

      <details className="mt-3 rounded-lg bg-sand-100 px-3 py-2">
        <summary className="min-h-8 cursor-pointer font-medium">Varför?</summary>
        <div className="mt-2 space-y-2 text-sm">
          {gap.calculation.length > 0 && (
            <ol className="list-decimal space-y-1 pl-5">
              {gap.calculation.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
          <p className="text-ink-soft">
            Källa: {gap.source}
            {gap.sourceSection && ` · ${gap.sourceSection}`}
            {gap.sourceUrl && (
              <>
                {" · "}
                <a href={gap.sourceUrl} target="_blank" rel="noreferrer" className="text-forest-700 underline">
                  Läs hos MCF
                </a>
              </>
            )}
          </p>
          {origin === "ai" && <p className="text-ink-soft">Den här bristen är skriven av AI. Kontrollera mot källan.</p>}
        </div>
      </details>

      {done ? (
        <p className="mt-3 flex items-center gap-2 text-forest-800">
          <Check size={18} aria-hidden="true" /> Uppgiften är klar
        </p>
      ) : (
        <button
          type="button"
          disabled={added}
          onClick={() => update((s) => ({ ...s, customQuests: addQuestOnce(s.customQuests, questFromGap(gap, origin)) }))}
          className="btn-secondary mt-3 disabled:opacity-60"
        >
          {added ? (
            <>
              <Check size={18} aria-hidden="true" /> Uppgift tillagd (se Uppgifter från analysen)
            </>
          ) : (
            <>
              <ListPlus size={18} aria-hidden="true" /> Gör till uppgift
            </>
          )}
        </button>
      )}
    </article>
  );
}
