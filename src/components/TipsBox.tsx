import { useId, useState } from "react";
import { ArrowRight, Check, Lightbulb, ListPlus, Loader2, MessageCircleQuestion } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAiTips } from "../state/useAiTips";
import { addQuestOnce } from "../logic/customQuests";
import { answerTipQuestion, dismissTip, KIND_LABEL, questFromTip, restoreTips, ruleTips, tipAction, tipsFor, type AiTip, type TipWhere } from "../logic/aiTips";
import { formatAmount, getActiveTarget, getBaseTarget } from "../logic/targets";
import { useGoTo } from "../state/NavContext";
import type { TargetId } from "../types";
import { hasOwnData } from "../logic/quickAnswers";
import AiTag from "./ui/AiTag";
import SourceLabelTag from "./ui/SourceLabelTag";
import { isSolo } from "../logic/solo";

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
        Svar på frågan: {tip.text}
      </label>
      <input
        id={id}
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        placeholder="Skriv ditt svar här"
        className="min-h-11 flex-1 rounded-lg border border-sand-300 bg-white px-3"
      />
      <button type="submit" disabled={!answer.trim()} className="btn-secondary disabled:opacity-60">
        Spara
      </button>
    </form>
  );
}

/** Fill in how much you have right in the tip (user feedback 2026-12-28). */
function InventoryForm({ targetId }: { targetId: TargetId }) {
  const { state, setInventory } = useApp();
  const id = useId();
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState<number | null>(null);
  const base = getBaseTarget(state, targetId);
  const target = getActiveTarget(state, targetId);
  if (!base || !target) return null;
  const have = state.inventory[targetId];
  const n = Number(value.replace(",", "."));
  const valid = value.trim() !== "" && Number.isFinite(n) && n >= 0;
  return (
    <form
      className="mt-2 rounded-lg bg-sand-100 p-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        setInventory(targetId, n);
        setSaved(n);
        setValue("");
      }}
    >
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        Hur mycket har ni nu? ({base.unit})
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={have === undefined ? "0" : String(have)}
          className="min-h-11 w-28 rounded-lg border border-sand-300 bg-white px-3"
        />
        <button type="submit" disabled={!valid} className="btn-secondary disabled:opacity-60">
          Spara
        </button>
      </div>
      <p className="mt-1 text-xs text-ink-soft" role="status">
        {saved !== null
          ? `Sparat: ${formatAmount(saved, base.unit)} av ${formatAmount(target.value, base.unit)}.`
          : have !== undefined
            ? `Sparat: ni har ${formatAmount(have, base.unit)} av ${formatAmount(target.value, base.unit)}.`
            : `Målet är ${formatAmount(target.value, base.unit)}. Sparas under Hushåll.`}
      </p>
    </form>
  );
}

function TipCard({ tip }: { tip: AiTip }) {
  const { state, update } = useApp();
  const quest = questFromTip(tip);
  const added = state.customQuests.some((q) => q.id === quest.id);
  const isQuestion = tip.kind === "fraga";
  const fromAi = tip.origin !== "rules";
  const action = tipAction(tip);
  const goTo = useGoTo();
  return (
    <li className={`rounded-xl border p-3 ${isQuestion ? "border-sky-200 bg-sky-50/70" : "border-sand-200 bg-white"}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1 text-xs font-medium text-ink-soft">
            {isQuestion && <MessageCircleQuestion size={14} aria-hidden="true" />} {KIND_LABEL[tip.kind]}
          </p>
          <p className="font-medium">{tip.title}</p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1">
          {fromAi && <AiTag label="AI" />}
          <SourceLabelTag label={tip.source} fromAi={fromAi} />
        </div>
      </div>
      <p className="mt-1 text-sm">{tip.text}</p>
      {action?.kind === "inventory" && <InventoryForm targetId={action.targetId} />}
      {isQuestion ? (
        <>
          <QuestionForm tip={tip} />
          <p className="mt-1 text-xs text-ink-soft">Svaret sparas i er profil på den här enheten.</p>
        </>
      ) : (
        tip.why && (
          <details className="mt-2 rounded-lg bg-sand-100 px-3 py-2">
            <summary className="min-h-8 cursor-pointer text-sm font-medium">Varför?</summary>
            <p className="mt-2 text-sm">{tip.why}</p>
            <p className="mt-2 text-xs text-ink-soft">
              Källa: {tip.source === "AI-förslag" ? (fromAi ? "AI-förslag" : "Näras eget förslag") : tip.source}
              {tip.section ? ` · ${tip.section}` : ""}
            </p>
          </details>
        )
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {action?.kind === "go" && goTo && (
          <button type="button" onClick={() => goTo("preparedness", action.sub)} className="btn-secondary">
            {action.label} <ArrowRight size={16} aria-hidden="true" />
          </button>
        )}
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

/** How many tips to show at most, so the box never takes over the page. */
const MAX_TIPS = 4;

/**
 * Proactive tips (spec 6), "regler först, AI:n förfinar": the app's own tips from MCF figures are shown at once,
 * and the AI's tips are added when (and if) they arrive. The AI never blocks the box, and its errors are a quiet note.
 */
export default function TipsBox({ where, compact = false }: Props) {
  const { state, update } = useApp();
  const { tips: t, refresh } = useAiTips();
  const result = t.status === "ok" ? t.result : t.status === "loading" || t.status === "error" ? t.previous : null;
  const aiTips = result ? tipsFor(result.tips, where, state.dismissedTips) : [];
  const aiKinds = new Set(aiTips.map((a) => a.kind));
  // The AI's tips come first. A rule tip of the same kind is left out, so the same advice is not shown twice.
  // On Min beredskap the gaps are already listed under "Viktigast just nu" once there is data, so they are not repeated.
  const gapsShownElsewhere = where === "beredskap" && hasOwnData(state);
  const rules = tipsFor(ruleTips(state), where, state.dismissedTips).filter(
    (r) => (r.kind === "kop" ? !gapsShownElsewhere : !aiKinds.has(r.kind)),
  );
  const shown = [...aiTips, ...rules].slice(0, MAX_TIPS);

  return (
    <section aria-labelledby={`tips-${where}-h`} className={compact ? "" : "px-4 pb-8"}>
      <h2 id={`tips-${where}-h`} className="mb-2 flex items-center gap-2 text-xl font-semibold text-forest-800">
        <Lightbulb size={20} aria-hidden="true" /> {isSolo(state) ? "Tips för dig" : "Tips för er"}
      </h2>
      {shown.length > 0 ? (
        <ul className="space-y-2">
          {shown.map((tip) => (
            <TipCard key={tip.id} tip={tip} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-soft">Inga nya tips här just nu.</p>
      )}
      <div aria-live="polite" className="mt-1 text-sm text-ink-soft">
        {t.status === "loading" && (
          <p className="flex items-center gap-2">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" /> AI:n letar efter fler tips för just er …
          </p>
        )}
        {t.status === "error" && (
          <p>
            AI:n hann inte ge egna tips. Tipsen ovan bygger på MCF.{" "}
            <button type="button" onClick={refresh} className="min-h-11 underline underline-offset-2">
              Försök igen
            </button>
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {t.status === "ok" && (
          <button type="button" onClick={refresh} className="min-h-11 px-1 text-sm text-ink-soft underline underline-offset-2">
            Nya tips från AI:n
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
