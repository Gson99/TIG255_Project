import { Check, Lightbulb, ListPlus } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { addQuestOnce } from "../logic/customQuests";
import type { PlaceShelterInfo } from "../logic/groupShelters";
import { dismissTip, proactiveTips, restoreTips, tipsFor, type ProactiveTip, type TipAction, type TipWhere } from "../logic/proactiveTips";
import SourceLabelTag from "./ui/SourceLabelTag";

function ActionButton({ action }: { action: TipAction }) {
  const { state, update } = useApp();
  if (action.kind === "scroll") {
    return (
      <button type="button" onClick={() => document.getElementById(action.targetId)?.scrollIntoView({ behavior: "smooth" })} className="btn-secondary">
        {action.label}
      </button>
    );
  }
  const added = state.customQuests.some((q) => q.id === action.quest.id);
  return (
    <button
      type="button"
      disabled={added}
      onClick={() => update((s) => ({ ...s, customQuests: addQuestOnce(s.customQuests, action.quest) }))}
      className="btn-secondary disabled:opacity-60"
    >
      {added ? <Check size={16} aria-hidden="true" /> : <ListPlus size={16} aria-hidden="true" />} {added ? "Uppgift tillagd" : action.label}
    </button>
  );
}

function TipCard({ tip }: { tip: ProactiveTip }) {
  const { update } = useApp();
  return (
    <li className="rounded-xl border border-sand-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium">{tip.text}</p>
        <SourceLabelTag label={tip.label} />
      </div>
      <details className="mt-2 rounded-lg bg-sand-100 px-3 py-2">
        <summary className="min-h-8 cursor-pointer text-sm font-medium">Varför?</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {tip.why.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-ink-soft">Källa: {tip.source}</p>
        {tip.label === "Ready Together" && (
          <p className="mt-1 text-xs text-ink-soft">Ready Together är en brittisk källa. Appen visar en sammanfattning, inte ordagranna citat.</p>
        )}
      </details>
      <div className="mt-2 flex flex-wrap gap-2">
        {tip.actions.map((a) => (
          <ActionButton key={a.label} action={a} />
        ))}
        <button type="button" onClick={() => update((s) => dismissTip(s, tip.id))} className="min-h-11 px-3 text-sm font-medium text-ink-soft underline underline-offset-2">
          Inte nu
        </button>
      </div>
    </li>
  );
}

type Props = {
  where: TipWhere;
  /** Nearest shelter per place, only for real shelter data (null or missing = no shelter tips). */
  shelterInfo?: PlaceShelterInfo[] | null;
  /** No outer padding (when the box sits inside a padded panel). */
  compact?: boolean;
};

/** Proactive tips for one view (spec 6). Simulated: the app's own rules. At most a few at a time, each with "Varför?" and "Inte nu". */
export default function TipsBox({ where, shelterInfo = null, compact = false }: Props) {
  const { state, update } = useApp();
  const tips = tipsFor(proactiveTips(state, shelterInfo), where);
  if (tips.length === 0 && state.dismissedTips.length === 0) return null;

  return (
    <section aria-labelledby={tips.length > 0 ? `tips-${where}-h` : undefined} className={compact ? "" : "px-4 pb-8"}>
      {tips.length > 0 && (
        <>
          <h2 id={`tips-${where}-h`} className="mb-2 flex items-center gap-2 text-xl font-semibold text-forest-800">
        <Lightbulb size={20} aria-hidden="true" /> Tips
        <span className="rounded-full bg-sand-100 px-2 py-0.5 text-xs font-normal text-ink">Simulerat: appens egna regler</span>
      </h2>
          <ul className="space-y-2">
          {tips.map((t) => (
            <TipCard key={t.id} tip={t} />
          ))}
          </ul>
        </>
      )}
      {state.dismissedTips.length > 0 && (
        <button type="button" onClick={() => update(restoreTips)} className="mt-1 min-h-11 px-1 text-sm text-ink-soft underline underline-offset-2">
          Visa avfärdade tips igen
        </button>
      )}
    </section>
  );
}
