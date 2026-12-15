import { useMemo, useState } from "react";
import { ArrowRight, Loader2, Sparkles } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { askNextStepAi, suggestNextStep, type AiNextStep } from "../logic/nextStep";
import AiTag from "./ui/AiTag";
import LabelledText from "./ui/LabelledText";

/** Shown under a quest that was just marked Klar: the next step, with "Varför?" and the source (spec 6). */
export default function NextStepCard({ doneTitle }: { doneTitle: string }) {
  const { state } = useApp();
  const ai = useAi();
  // Chosen once, when the quest is marked Klar. It should not jump around while the user keeps working.
  const step = useMemo(() => suggestNextStep(state), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  const [aiStep, setAiStep] = useState<AiNextStep | null>(null);
  const [failed, setFailed] = useState(false);

  async function askServer() {
    setBusy(true);
    setFailed(false);
    const r = await askNextStepAi(ai.adapter, state, doneTitle);
    setAiStep(r);
    setFailed(r === null);
    setBusy(false);
  }

  if (!step && ai.mode !== "server") return null;

  return (
    <div className="feedback-in mt-3 rounded-xl border border-forest-200 bg-white p-3">
      <p className="flex items-center gap-2 font-semibold text-forest-900">
        <ArrowRight size={16} aria-hidden="true" /> Nästa steg
        <span className="rounded-full bg-sand-100 px-2 py-0.5 text-xs font-normal">Appens uträkning, ingen AI</span>
      </p>
      {step ? (
        <>
          <p className="mt-1 font-medium">{step.title}</p>
          <p className="text-sm">{step.description}</p>
          <details className="mt-2 rounded-lg bg-sand-100 px-3 py-2">
            <summary className="min-h-8 cursor-pointer text-sm font-medium">Varför?</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {step.why.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-ink-soft">Källa: {step.source}</p>
          </details>
        </>
      ) : (
        <p className="mt-1 text-sm">Inget mer att föreslå just nu.</p>
      )}

      {ai.mode === "server" && (
        <div className="mt-2">
          {!aiStep && (
            <button type="button" onClick={askServer} disabled={busy} className="btn-secondary">
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
              {busy ? `Frågar ${ai.serverName} …` : `Fråga ${ai.serverName} om nästa steg`}
            </button>
          )}
          {failed && <p className="mt-1 text-sm text-ink-soft">{ai.serverName} kunde inte nås. Förslaget ovan är appens eget.</p>}
          {aiStep && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
              <AiTag label="AI-svar" />
              <div className="mt-1">
                <LabelledText text={aiStep.text} />
              </div>
              {aiStep.sources.length > 0 && <p className="mt-1 text-xs text-ink-soft">Baserat på: {aiStep.sources.map((s) => s.label).join(", ")}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
