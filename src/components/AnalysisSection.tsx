import { useMemo, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { analyzeRules } from "../logic/analysis";
import { runAiAnalysis, type AiAnalysisResult } from "../logic/analysisRunner";
import AiTag from "./ui/AiTag";
import GapCard from "./GapCard";

/** Full analysis: the app's own calculation (always), plus the AI's analysis in server mode. */
export default function AnalysisSection() {
  const { state } = useApp();
  const ai = useAi();
  const rules = useMemo(() => analyzeRules(state), [state]);
  const [busy, setBusy] = useState(false);
  const [aiResult, setAiResult] = useState<AiAnalysisResult | null>(null);

  async function askServer() {
    setBusy(true);
    setAiResult(await runAiAnalysis(ai.adapter, state));
    setBusy(false);
  }

  const shown = aiResult?.analysis ?? rules;
  const isAi = shown.origin === "ai";

  return (
    <div className="space-y-3">
      <p className="text-ink-soft">
        Vi jämför det ni har med MCF:s mål för sju dagar hemma, och visar uträkningen steg för steg. Fyll i ert förråd under fliken Hushåll för
        ett bättre resultat.
      </p>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {isAi ? <AiTag label={`AI-analys (${ai.serverName})`} /> : <span className="rounded-full bg-sand-100 px-2 py-0.5">Appens uträkning mot MCF:s mål, ingen AI</span>}
        {ai.mode === "server" && (
          <button type="button" onClick={askServer} disabled={busy} className="btn-secondary">
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
            {busy ? "Analyserar …" : isAi ? `Analysera igen med ${ai.serverName}` : `Analysera med ${ai.serverName}`}
          </button>
        )}
        {isAi && (
          <button type="button" onClick={() => setAiResult(null)} className="btn-secondary">
            Visa appens egen uträkning
          </button>
        )}
      </div>

      {aiResult?.note && (
        <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900" role="status">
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
