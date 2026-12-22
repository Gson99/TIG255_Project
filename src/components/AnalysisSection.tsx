import { useEffect, useMemo, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { analyzeRules } from "../logic/analysis";
import { runAiAnalysis, type AiAnalysisResult } from "../logic/analysisRunner";
import { buildServerContext } from "../logic/ai/context";
import { hashText } from "../logic/aiTips";
import AiTag from "./ui/AiTag";
import GapCard from "./GapCard";

/** The AI's analysis per version of the group's data, so it is not asked again when the tab is opened again. */
const aiCache = new Map<string, AiAnalysisResult>();

/**
 * Full analysis: the app's own calculation is shown at once, and in server mode the AI analyses the same data
 * automatically in the background (spec 6, persona test 2026-12-17). The user never has to press a button for it.
 */
export default function AnalysisSection() {
  const { state } = useApp();
  const ai = useAi();
  const rules = useMemo(() => analyzeRules(state), [state]);
  const key = useMemo(() => hashText(JSON.stringify(buildServerContext(state, "hemberedskapsanalys"))), [state]);
  const [busy, setBusy] = useState(false);
  const [aiResult, setAiResult] = useState<AiAnalysisResult | null>(() => aiCache.get(key) ?? null);
  const [showRules, setShowRules] = useState(false);

  async function askServer(force: boolean) {
    const cached = aiCache.get(key);
    if (cached && !force) return setAiResult(cached);
    setBusy(true);
    const r = await runAiAnalysis(ai.adapter, state);
    if (r.analysis) aiCache.set(key, r);
    setAiResult(r);
    setBusy(false);
  }

  // Automatic: when the tab is opened and when the data changes (after a pause, so typing does not start many calls).
  useEffect(() => {
    if (ai.mode !== "server") return;
    if (aiCache.has(key)) return setAiResult(aiCache.get(key)!);
    setAiResult(null);
    const t = setTimeout(() => void askServer(false), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ai.mode]);

  const shown = !showRules && aiResult?.analysis ? aiResult.analysis : rules;
  const isAi = shown.origin === "ai";

  return (
    <div className="space-y-3">
      <p className="text-ink-soft">
        Vi jämför det ni har med MCF:s mål för sju dagar hemma och visar uträkningen steg för steg. Fyll i ert förråd under fliken Hushåll för ett
        bättre resultat.
      </p>

      <div className="flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
        {isAi ? <AiTag label="AI-analys" /> : <span className="rounded-full bg-sand-100 px-2 py-0.5">Appens uträkning mot MCF:s mål, ingen AI</span>}
        {busy && (
          <span className="flex items-center gap-1 text-ink-soft">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" /> AI:n granskar också er beredskap …
          </span>
        )}
        {ai.mode === "server" && !busy && aiResult && (
          <button type="button" onClick={() => void askServer(true)} className="btn-secondary">
            <Sparkles size={16} aria-hidden="true" /> Analysera igen
          </button>
        )}
        {aiResult?.analysis && (
          <button type="button" onClick={() => setShowRules((v) => !v)} className="btn-secondary">
            {showRules ? "Visa AI:ns analys" : "Visa appens egen uträkning"}
          </button>
        )}
      </div>

      {aiResult?.note && !aiResult.analysis && (
        <p className="rounded-lg bg-sand-100 p-2 text-sm" role="status">
          {aiResult.note}
        </p>
      )}

      <p className="rounded-2xl bg-forest-50 p-4 text-forest-900">{shown.summary}</p>

      {shown.calculations.length > 0 && (
        <details className="rounded-2xl border border-sand-200 bg-white p-4">
          <summary className="cursor-pointer font-medium">Uträkning steg för steg</summary>
          <div className="mt-3 space-y-3">
            {shown.calculations.map((c) => (
              <div key={c.description}>
                <p className="font-medium">{c.description}</p>
                <p className="mt-1 text-sm whitespace-pre-wrap">{c.calculation}</p>
              </div>
            ))}
          </div>
        </details>
      )}

      {shown.gaps.map((g, i) => (
        <GapCard key={g.id} gap={g} origin={shown.origin} rank={i + 1} />
      ))}

      {isAi && aiResult && aiResult.sources.length > 0 && (
        <p className="text-sm text-ink-soft">Baserat på: {aiResult.sources.map((s) => s.label).join(", ")}</p>
      )}
    </div>
  );
}
