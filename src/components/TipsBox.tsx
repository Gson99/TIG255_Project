import { useId, useState } from "react";
import { Check, Lightbulb, ListPlus, Loader2, MessageCircleQuestion, RefreshCw } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { useAiTips } from "../state/useAiTips";
import { addQuestOnce } from "../logic/customQuests";
import { answerTipQuestion, dismissTip, KIND_LABEL, questFromTip, restoreTips, tipsFor, type AiTip, type TipWhere } from "../logic/aiTips";
import AiTag from "./ui/AiTag";
import SourceLabelTag from "./ui/SourceLabelTag";

function QuestionForm({ tip }: { tip: AiTip }) {
  const { update } = useApp();
  const id = useId();
  const [answer, setAnswer] = useState("");
  return (
    <form
      className="mt-2 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        update((s) => answerTipQuestion(s, tip, answer));
      }}
    >
      <label htmlFor={id} className="sr-only">
        Ditt svar
      </label>
      <input
        id={id}
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        placeholder="Ditt svar"
        className="min-h-11 flex-1 rounded-lg border border-sand-300 bg-white px-3"
      />
      <button type="submit" disabled={!answer.trim()} className="btn-secondary disabled:opacity-60">
        Spara
      </button>
    </form>
  );
}

function TipCard({ tip }: { tip: AiTip }) {
  const { state, update } = useApp();
  const quest = questFromTip(tip);
  const added = state.customQuests.some((q) => q.id === quest.id);
  const isQuestion = tip.kind === "fraga";
  return (
    <li className={`rounded-xl border p-3 ${isQuestion ? "border-sky-200 bg-sky-50/70" : "border-sand-200 bg-white"}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1 text-xs font-medium text-ink-soft">
            {isQuestion && <MessageCircleQuestion size={14} aria-hidden="true" />} {KIND_LABEL[tip.kind]}
          </p>
          <p className="font-medium">{tip.title}</p>
        </div>
        <SourceLabelTag label={tip.source} />
      </div>
      <p className="mt-1 text-sm">{tip.text}</p>
      {isQuestion ? (
        <>
          <QuestionForm tip={tip} />
          <p className="mt-1 text-xs text-ink-soft">Svaret sparas i er profil på den här enheten. AI:n använder det för nästa tips.</p>
        </>
      ) : (
        tip.why && (
          <details className="mt-2 rounded-lg bg-sand-100 px-3 py-2">
            <summary className="min-h-8 cursor-pointer text-sm font-medium">Varför?</summary>
            <p className="mt-2 text-sm">{tip.why}</p>
            <p className="mt-2 text-xs text-ink-soft">
              Källa: {tip.source}
              {tip.section ? ` · ${tip.section}` : ""}
            </p>
          </details>
        )
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {!isQuestion && (
          <button
            type="button"
            disabled={added}
            onClick={() => update((s) => ({ ...s, customQuests: addQuestOnce(s.customQuests, quest) }))}
            className="btn-secondary disabled:opacity-60"
          >
            {added ? <Check size={16} aria-hidden="true" /> : <ListPlus size={16} aria-hidden="true" />} {added ? "Uppgift tillagd" : "Gör till uppgift"}
          </button>
        )}
        <button type="button" onClick={() => update((s) => dismissTip(s, tip.id))} className="min-h-11 px-3 text-sm font-medium text-ink-soft underline underline-offset-2">
          Inte nu
        </button>
      </div>
    </li>
  );
}

type Props = {
  where: TipWhere;
  /** No outer padding (when the box sits inside a padded panel). */
  compact?: boolean;
};

/**
 * Proactive tips and questions from the AI (spec 6). They come automatically, without the user asking, and are
 * fetched again when the group's data changes. Each tip has "Varför?", its source and "Inte nu".
 */
export default function TipsBox({ where, compact = false }: Props) {
  const { state, update } = useApp();
  const ai = useAi();
  const { tips: t, refresh } = useAiTips();
  const result = t.status === "ok" ? t.result : t.status === "loading" || t.status === "error" ? t.previous : null;
  const shown = result ? tipsFor(result.tips, where, state.dismissedTips) : [];

  return (
    <section aria-labelledby={`tips-${where}-h`} className={compact ? "" : "px-4 pb-8"}>
      <h2 id={`tips-${where}-h`} className="mb-2 flex items-center gap-2 text-xl font-semibold text-forest-800">
        <Lightbulb size={20} aria-hidden="true" /> Tips från AI:n
        <AiTag label="AI" />
      </h2>
      <div aria-live="polite" className="space-y-2">
        {t.status === "no-ai" && ai.status !== "checking" && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
            Tipsen kommer från AI:n via servern ({ai.serverName}, eller Llama lokalt utan internet). Ingen sådan AI är ansluten just nu.
          </p>
        )}
        {t.status === "loading" && (
          <p className="flex items-center gap-2 text-sm text-ink-soft">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" /> AI:n tittar på er beredskap …
          </p>
        )}
        {t.status === "error" && (
          <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950" role="alert">
            <p>{t.message}</p>
            <button type="button" onClick={refresh} className="btn-secondary mt-2 inline-flex items-center gap-1">
              <RefreshCw size={16} aria-hidden="true" /> Försök igen
            </button>
          </div>
        )}
        {t.status === "ok" && shown.length === 0 && <p className="text-sm text-ink-soft">Inga nya tips här just nu.</p>}
      </div>
      {shown.length > 0 && (
        <ul className="mt-2 space-y-2">
          {shown.map((tip) => (
            <TipCard key={tip.id} tip={tip} />
          ))}
        </ul>
      )}
      {result && result.sources.length > 0 && (
        <p className="mt-2 text-xs text-ink-soft">Baserat på: {[...new Set(result.sources.map((s) => s.label))].join(", ")}</p>
      )}
      <div className="mt-1 flex flex-wrap gap-2">
        {t.status === "ok" && (
          <button type="button" onClick={refresh} className="min-h-11 px-1 text-sm text-ink-soft underline underline-offset-2">
            Nya tips
          </button>
        )}
        {state.dismissedTips.length > 0 && (
          <button type="button" onClick={() => update(restoreTips)} className="min-h-11 px-1 text-sm text-ink-soft underline underline-offset-2">
            Visa avfärdade tips igen
          </button>
        )}
      </div>
    </section>
  );
}
