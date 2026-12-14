import { useState } from "react";
import { Loader2, RotateCcw, Sparkles } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { suggestTarget, type TargetSuggestion } from "../logic/aiSuggest";
import SuggestionCard from "./SuggestionCard";
import { formatAmount, getActiveTarget, getBaseTarget, TARGET_LABELS } from "../logic/targets";
import type { TargetId } from "../types";
import InventoryField from "./InventoryField";
import NumberField from "./ui/NumberField";
import SourceTag from "./ui/SourceTag";

/** One household target: base value (MCF) → optional AI suggestion → the user decides. */
export default function TargetCard({ targetId }: { targetId: TargetId }) {
  const { state, setTargetOverride } = useApp();
  const ai = useAi();
  const [pending, setPending] = useState(false);
  const [suggestion, setSuggestion] = useState<TargetSuggestion | null>(null);
  const base = getBaseTarget(state, targetId);
  const active = getActiveTarget(state, targetId);
  if (!base || !active) return null;

  async function askAi() {
    if (!ai.suggestModel) return;
    setPending(true);
    setSuggestion(null);
    setSuggestion(await suggestTarget(state, targetId, ai.suggestModel));
    setPending(false);
  }

  return (
    <article className="rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{TARGET_LABELS[targetId]}</h3>
        <SourceTag source={active.source} />
      </div>

      <NumberField
        label="Förslag – justera efter ert hushåll"
        value={active.value}
        unit={base.unit}
        onCommit={(v) => {
          if (v === null) return;
          setTargetOverride(targetId, { value: v, source: "user" });
        }}
      />

      {active.source === "ai" && active.reason && (
        <p className="mt-2 rounded-lg bg-sky-50 p-2 text-sm text-sky-900">
          <span className="font-medium">AI:s motivering:</span> {active.reason}
        </p>
      )}

      <p className="mt-2 text-sm text-ink-soft">
        Grundvärde: {formatAmount(base.value, base.unit)} · {base.sourceLabel}
      </p>

      {active.source !== "mcf" && (
        <button
          type="button"
          onClick={() => setTargetOverride(targetId, null)}
          className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-forest-700 underline-offset-2 hover:underline"
        >
          <RotateCcw size={16} aria-hidden="true" /> Återställ till grundvärdet
        </button>
      )}

      {ai.suggestModel && (
        <button
          type="button"
          onClick={askAi}
          disabled={pending}
          className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 text-sm font-medium text-sky-900 disabled:opacity-60"
        >
          {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
          {pending ? "Tänker …" : "Föreslå anpassning"}
        </button>
      )}

      {suggestion && !suggestion.ok && (
        <p className="mt-2 rounded-lg bg-sand-100 p-2 text-sm" role="status">
          Förslaget kunde inte användas – grundvärdet gäller.
        </p>
      )}

      {suggestion?.ok && (
        <SuggestionCard
          acceptLabel="Använd förslaget"
          rejectLabel="Behåll grundvärdet"
          onAccept={() => {
            setTargetOverride(targetId, { value: suggestion.value, source: "ai", reason: suggestion.reason });
            setSuggestion(null);
          }}
          onReject={() => {
            setTargetOverride(targetId, null);
            setSuggestion(null);
          }}
        >
          <p className="text-lg font-semibold">{formatAmount(suggestion.value, base.unit)}</p>
          <p className="text-sm">{suggestion.reason}</p>
        </SuggestionCard>
      )}

      <div className="mt-3 border-t border-sand-200 pt-3">
        <InventoryField targetId={targetId} />
      </div>
    </article>
  );
}
