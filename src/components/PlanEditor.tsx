import { Loader2, Lock, Sparkles } from "lucide-react";
import { useId, useState } from "react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { suggestPlanText } from "../logic/aiSuggest";
import SuggestionCard from "./SuggestionCard";
import { PLAN_FIXED_LINE, PLAN_TEMPLATE } from "../state/defaultState";

/** "Vår plan": a plan agreed in advance. The MCF-based first line is fixed. */
export default function PlanEditor() {
  const { state, setPlan } = useApp();
  const ai = useAi();
  const id = useId();
  const suggestionId = useId();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);

  async function askAi() {
    if (!ai.model) return;
    setPending(true);
    setFailed(false);
    setDraft(null);
    const text = await suggestPlanText(state.householdPlan, ai.model);
    if (text) setDraft(text);
    else setFailed(true);
    setPending(false);
  }

  return (
    <div className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
      <p className="flex items-start gap-2 rounded-xl bg-forest-50 p-3 font-medium text-forest-900">
        <Lock size={18} className="mt-1 shrink-0" aria-hidden="true" />
        <span>
          {PLAN_FIXED_LINE}
          <span className="mt-1 block text-xs font-normal text-forest-700">Fast rad, baserad på MCF:s råd</span>
        </span>
      </p>

      <label htmlFor={id} className="block text-sm text-ink-soft">
        Skriv era svar under rubrikerna. Sparas automatiskt på den här enheten.
      </label>
      <textarea
        id={id}
        value={state.householdPlan}
        onChange={(e) => setPlan(e.target.value)}
        rows={12}
        className="w-full rounded-xl border border-sand-300 bg-paper p-3 text-base leading-relaxed"
      />
      {ai.status === "online" && (
        <button
          type="button"
          onClick={askAi}
          disabled={pending || state.householdPlan === PLAN_TEMPLATE}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 text-sm font-medium text-sky-900 disabled:opacity-60"
        >
          {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
          {pending ? "Tänker …" : "Hjälp mig formulera"}
        </button>
      )}
      {ai.status === "online" && state.householdPlan === PLAN_TEMPLATE && (
        <p className="text-xs text-ink-soft">Skriv några anteckningar först, så kan AI:n hjälpa till att formulera dem.</p>
      )}
      {failed && (
        <p className="rounded-lg bg-sand-100 p-2 text-sm" role="status">
          Förslaget kunde inte tas fram. Din text är oförändrad.
        </p>
      )}
      {draft !== null && (
        <SuggestionCard
          acceptLabel="Använd texten"
          rejectLabel="Behåll min text"
          onAccept={() => {
            setPlan(draft);
            setDraft(null);
          }}
          onReject={() => setDraft(null)}
        >
          <label htmlFor={suggestionId} className="mb-1 block text-sm">
            Förslag – redigera gärna innan du använder det. Raden om flyglarm ligger kvar oförändrad.
          </label>
          <textarea
            id={suggestionId}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={10}
            className="w-full rounded-lg border border-sky-200 bg-white p-2 text-base"
          />
        </SuggestionCard>
      )}

      {state.householdPlan !== PLAN_TEMPLATE && (
        <button
          type="button"
          onClick={() => {
            if (confirm("Vill du börja om med den tomma mallen?")) setPlan(PLAN_TEMPLATE);
          }}
          className="min-h-11 text-sm font-medium text-forest-700 underline-offset-2 hover:underline"
        >
          Börja om med mallen
        </button>
      )}
    </div>
  );
}
