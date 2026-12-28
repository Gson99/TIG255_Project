import { useState } from "react";
import { Check, ListPlus, Loader2, Sparkles } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { addQuestOnce, questFromPlanGap } from "../logic/customQuests";
import { applyPlanChanges, planGapQuestId, planGaps, type PlanGap } from "../logic/plan";
import { runAiPlanReview, type PlanReviewResult } from "../logic/exerciseRunner";
import AiTag from "./ui/AiTag";
import SourceTag from "./ui/SourceTag";
import SuggestionCard from "./SuggestionCard";
import { isSolo } from "../logic/solo";

function GapSourceTag({ source }: { source: PlanGap["source"] }) {
  if (source === "MCF") return <SourceTag source="mcf" />;
  // The plan check is the app's own rules: its own ideas are not from the AI (persona test 2026-12-17).
  if (source === "AI-förslag")
    return <span className="inline-block rounded-full border border-sand-300 bg-sand-100 px-2 py-0.5 text-xs font-medium text-ink">Förslag från Nära</span>;
  return (
    <span className="inline-block rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
      Ready Together
    </span>
  );
}

function GapItem({ gap }: { gap: PlanGap }) {
  const { state, update } = useApp();
  const questId = planGapQuestId(gap.id);
  const added = state.customQuests.some((q) => q.id === questId);
  const done = state.completedQuestIds.includes(questId);

  return (
    <li className="rounded-xl border border-sand-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold">{gap.title}</p>
        <GapSourceTag source={gap.source} />
      </div>
      <p className="mt-1 text-sm">{gap.description}</p>
      <p className="mt-1 text-sm text-ink-soft">
        <span className="font-medium">Så gör ni:</span> {gap.suggestion}
      </p>
      <details className="mt-2 rounded-lg bg-sand-100 px-3 py-2">
        <summary className="min-h-8 cursor-pointer text-sm font-medium">Varför?</summary>
        <p className="mt-2 text-sm">{gap.why}</p>
        <p className="mt-1 text-xs text-ink-soft">
          Källa: {gap.source === "AI-förslag" ? "Näras eget förslag" : gap.source} · {gap.sourceSection}
        </p>
      </details>
      <div className="mt-2 flex flex-wrap gap-2">
        {gap.patch && (
          <button type="button" onClick={() => update((s) => applyPlanChanges(s, gap.patch).state)} className="btn-secondary">
            <Check size={16} aria-hidden="true" /> Använd förslaget
          </button>
        )}
        {done ? (
          <span className="flex min-h-11 items-center gap-2 text-sm text-forest-800">
            <Check size={16} aria-hidden="true" /> Uppgiften är klar
          </span>
        ) : (
          <button
            type="button"
            disabled={added}
            onClick={() => update((s) => ({ ...s, customQuests: addQuestOnce(s.customQuests, questFromPlanGap(gap)) }))}
            className="btn-secondary disabled:opacity-60"
          >
            <ListPlus size={16} aria-hidden="true" /> {added ? "Uppgift tillagd" : "Gör till uppgift"}
          </button>
        )}
      </div>
    </li>
  );
}

/** Gaps in the plan. The app's own rules (planGaps) always; the AI's review on request in server mode. */
export default function PlanGaps() {
  const { state, update } = useApp();
  const ai = useAi();
  const names = state.profile.members.map((m) => m.name);
  const gaps = planGaps(state.plan, names, { solo: isSolo(state) });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PlanReviewResult | null>(null);
  const [applied, setApplied] = useState(false);

  async function review() {
    setBusy(true);
    setApplied(false);
    setResult(await runAiPlanReview(ai.adapter, state));
    setBusy(false);
  }

  const draft = result?.review ? applyPlanChanges(state, result.review.changes, { keepExisting: true }) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-sand-100 px-2 py-0.5">Appens kontroll av planen, ingen AI</span>
        {ai.mode === "server" && (
          <button type="button" onClick={review} disabled={busy} className="btn-secondary">
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
            {busy ? "Granskar …" : "Be AI:n granska planen"}
          </button>
        )}
      </div>

      {result?.note && (
        <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900" role="status">
          {result.note}
        </p>
      )}

      {result?.review && (
        <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3">
          <AiTag label={"AI:ns genomgång"} />
          {result.review.gaps.length > 0 && (
            <div>
              <p className="text-sm font-medium">Luckor</p>
              <ul className="list-disc pl-5 text-sm">
                {result.review.gaps.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
          )}
          {result.review.suggestions.length > 0 && (
            <div>
              <p className="text-sm font-medium">Förslag</p>
              <ul className="list-disc pl-5 text-sm">
                {result.review.suggestions.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
          )}
          {result.sources.length > 0 && <p className="text-sm text-ink-soft">Baserat på: {result.sources.map((s) => s.label).join(", ")}</p>}
          {draft && draft.applied.length > 0 && !applied && (
            <SuggestionCard
              acceptLabel="Fyll i det som saknas"
              rejectLabel="Nej tack"
              onAccept={() => {
                update((s) => applyPlanChanges(s, result.review?.changes, { keepExisting: true }).state);
                setApplied(true);
              }}
              onReject={() => setResult(null)}
            >
              <p className="font-medium">AI:ns utkast fyller bara i tomma fält. Det ni redan skrivit ändras inte.</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                {draft.applied.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </SuggestionCard>
          )}
          {applied && <p className="text-sm text-forest-800">Utkastet är sparat i planen.</p>}
        </div>
      )}

      {gaps.length === 0 ? (
        <p className="rounded-2xl bg-forest-50 p-4 text-forest-900">Inga luckor hittades i planen. Gå gärna igenom den tillsammans och öva i Öva en kris längre ner.</p>
      ) : (
        <ul className="space-y-2">
          {gaps.map((g) => (
            <GapItem key={g.id} gap={g} />
          ))}
        </ul>
      )}
    </div>
  );
}
