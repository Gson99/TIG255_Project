import { useEffect, useId, useRef, useState } from "react";
import { Check, ListPlus, Loader2, Sparkles } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { addQuestOnce, questExists, questFromProposalInput } from "../logic/customQuests";
import { exerciseQuestInput, SCENARIO_LIST, scenarioFacit, type ExerciseAnalysis, type ExerciseQuest, type Scenario, type ScenarioId } from "../logic/exercise";
import { getScenario, runAiExercise, type ExerciseResult } from "../logic/exerciseRunner";
import { markExercised } from "../logic/exerciseReminder";
import { livesAlone } from "../logic/solo";
import AiTag from "./ui/AiTag";
import LabelledText from "./ui/LabelledText";

function Findings({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="font-semibold">{title}</h4>
      <ul className="mt-1 space-y-1">
        {items.map((t) => (
          <li key={t} className="list-none">
            <LabelledText text={t} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function QuestSuggestion({ quest, linkedBy }: { quest: ExerciseQuest; linkedBy: string }) {
  const { state, update } = useApp();
  const custom = questFromProposalInput(exerciseQuestInput(quest));
  if (!custom) return null;
  const exists = questExists(state.customQuests, custom);
  return (
    <li className="rounded-xl border border-sand-200 bg-white p-3">
      <p className="font-medium">{quest.title}</p>
      <p className="text-sm">{quest.description}</p>
      <p className="mt-1 text-xs text-ink-soft">
        Källa: {quest.source}
        {custom.mapPlace && " · Visas på kartan"}
        {linkedBy && ` · ${linkedBy}`}
      </p>
      <button
        type="button"
        disabled={exists}
        onClick={() => update((s) => ({ ...s, customQuests: addQuestOnce(s.customQuests, custom) }))}
        className="btn-secondary mt-2 disabled:opacity-60"
      >
        {exists ? (
          <>
            <Check size={16} aria-hidden="true" /> Uppgiften finns redan
          </>
        ) : (
          <>
            <ListPlus size={16} aria-hidden="true" /> Lägg till som uppgift
          </>
        )}
      </button>
    </li>
  );
}

/**
 * "Öva en kris" (skill krisovning, spec 4.4). The AI writes the scenario for the group and analyses the answer.
 * Without AI (or when it is slow) the app's own scenario is used, and the answer is compared with MCF's advice.
 */
export default function ExerciseSection() {
  const { state, update } = useApp();
  const ai = useAi();
  const answerId = useId();
  const [scenarioId, setScenarioId] = useState<ScenarioId | null>(null);
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [notice, setNotice] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ analysis: ExerciseAnalysis; sources: ExerciseResult["sources"] } | null>(null);
  const [analysisError, setAnalysisError] = useState<string | undefined>();
  /** This answer has been counted as an exercise. */
  const [counted, setCounted] = useState(false);
  const confirmation = useRef<HTMLParagraphElement>(null);
  const focusConfirmation = useRef(false);
  // False once the section is gone (another tab, e.g. to "Börja om"), so that a late AI answer counts nothing.
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!counted || !focusConfirmation.current) return;
    focusConfirmation.current = false;
    confirmation.current?.focus({ preventScroll: true });
  }, [counted]);

  // The scenario is rebuilt when the choice changes, so names and places always match the profile.
  useEffect(() => {
    if (!scenarioId) return;
    let cancelled = false;
    setLoading(true);
    setResult(null);
    setAnalysisError(undefined);
    getScenario(ai.adapter, state, scenarioId).then((r) => {
      if (cancelled) return;
      setScenario(r.scenario);
      setNotice(r.error);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // The state is read when the scenario is chosen, not on every keystroke elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenarioId, ai.adapter.mode]);

  async function analyze() {
    if (!scenario || !answer.trim()) return;
    setBusy(true);
    const r = await runAiExercise(ai.adapter, state, scenario, answer);
    if (!alive.current) return;
    setResult(r.analysis ? { analysis: r.analysis, sources: r.sources } : null);
    setAnalysisError(r.error);
    setBusy(false);
    // A finished analysis counts as an exercise (see the reminder in the house).
    if (r.analysis) count();
  }

  function count() {
    update((s) => markExercised(s, new Date()));
    setCounted(true);
  }

  const analysis = result?.analysis;
  const facit = scenarioId ? scenarioFacit(scenarioId) : null;

  return (
    <div className="space-y-4">
      <p className="text-ink-soft">
        MCF tycker att man ska öva en påhittad kris med personer som är viktiga för en. Välj ett scenario, skriv vad ni skulle göra, och få en genomgång. Det är en övning, inte en förutsägelse.
      </p>


      <div className="grid grid-cols-1 gap-2" role="group" aria-label="Välj scenario">
        {SCENARIO_LIST.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={scenarioId === s.id}
            onClick={() => {
              setScenarioId(s.id);
              setAnswer("");
              setCounted(false);
            }}
            className={`min-h-12 rounded-xl border p-3 text-left ${
              scenarioId === s.id ? "border-forest-600 bg-forest-50" : "border-sand-200 bg-white"
            }`}
          >
            <span className="block font-medium">{s.title}</span>
            <span className="block text-sm text-ink-soft">{s.short}</span>
          </button>
        ))}
      </div>

      {loading && (
        <p className="flex items-center gap-2 text-ink-soft" role="status">
          <Loader2 size={18} className="animate-spin" aria-hidden="true" /> Skapar scenariot …
        </p>
      )}

      {!loading && notice && (
        <p className="rounded-lg bg-sand-100 p-3 text-sm" role="status">
          {notice}
        </p>
      )}

      {scenario && !loading && (
        <div className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            {scenario.origin === "ai" ? (
              <AiTag label="Scenario från AI:n" />
            ) : (
              <span className="rounded-full bg-sand-100 px-2 py-0.5 text-xs font-medium">Appens scenario, ingen AI</span>
            )}
          </div>
          <h3 className="text-lg font-semibold">{scenario.title}</h3>
          <p>{scenario.text}</p>
          {scenario.questions.map((q) => (
            <p key={q} className="font-medium">
              {q}
            </p>
          ))}
          {scenario.hint && <p className="text-sm text-ink-soft">{scenario.hint}</p>}
          {scenario.sources.length > 0 && (
            <p className="text-sm text-ink-soft">Underlag: {scenario.sources.map((s) => s.label).join(", ")}</p>
          )}

          <div>
            <label htmlFor={answerId} className="mb-1 block text-sm text-ink-soft">
              Ert svar
            </label>
            <textarea
              id={answerId}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              rows={5}
              placeholder="Skriv med era egna ord vad var och en gör."
              className="w-full rounded-xl border border-sand-300 bg-paper p-3 text-base"
            />
          </div>
          {ai.mode === "server" && (
          <button
            type="button"
            onClick={analyze}
            disabled={busy || !answer.trim()}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-forest-600 font-semibold text-white hover:bg-forest-700 disabled:opacity-50"
          >
            {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Sparkles size={18} aria-hidden="true" />}
            {busy ? "Analyserar …" : "Analysera vårt svar"}
          </button>
          )}
          {facit && (ai.mode !== "server" || analysisError) && (
            <details className="rounded-xl bg-forest-50 p-3" open={Boolean(analysisError)}>
              <summary className="min-h-8 cursor-pointer font-medium">Jämför med MCF:s råd</summary>
              <p className="mt-2 text-sm">{facit.text}</p>
              <p className="mt-1 text-xs text-ink-soft">
                Källa:{" "}
                {facit.url ? (
                  <a href={facit.url} target="_blank" rel="noreferrer" className="underline">
                    {facit.source}
                  </a>
                ) : (
                  facit.source
                )}
              </p>
            </details>
          )}
          {counted ? (
            <p ref={confirmation} tabIndex={-1} role="status" className="flex items-center gap-2 text-forest-800">
              <Check size={18} aria-hidden="true" /> Övningen är noterad.
            </p>
          ) : (
            <button
              type="button"
              onClick={() => {
                focusConfirmation.current = true;
                count();
              }}
              disabled={!answer.trim()}
              className="btn-secondary w-full justify-center disabled:opacity-50"
            >
              {livesAlone(state) ? "Jag är klar med övningen" : "Vi är klara med övningen"}
            </button>
          )}
        </div>
      )}

      {analysisError && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950" role="alert">
          {analysisError}
        </p>
      )}

      {analysis && (
        <div className="space-y-4 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm" aria-live="polite">
          <AiTag label={"AI-analys"} />
          <Findings title="Det här är väl planerat" items={analysis.goodPlanned} />
          <Findings title="Risker ni inte har tänkt på" items={analysis.risks} />
          <Findings title="Resurser som saknas" items={analysis.missingResources} />
          <Findings title="Problem med att nå varandra" items={analysis.communicationProblems} />
          <Findings title="Förbättringar" items={analysis.improvements} />
          {analysis.newQuests.length > 0 && (
            <div>
              <h4 className="font-semibold">Förslag på nya uppgifter</h4>
              <ul className="mt-2 space-y-2">
                {analysis.newQuests.map((q) => (
                  <QuestSuggestion key={q.title} quest={q} linkedBy="AI-förslag" />
                ))}
              </ul>
            </div>
          )}
          {result && result.sources.length > 0 && (
            <p className="text-sm text-ink-soft">Baserat på: {result.sources.map((s) => s.label).join(", ")}</p>
          )}
          <p className="text-xs text-ink-soft">Det här är vägledning. Hitta bekräftad information hos myndigheter, till exempel Krisinformation.se.</p>
        </div>
      )}
    </div>
  );
}
