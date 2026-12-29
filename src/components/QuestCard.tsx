import { useEffect, useState } from "react";
import { Check, ExternalLink, GraduationCap, Map as MapIcon, Printer, NotebookPen, Undo2, Users } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { GRILL_WARNING } from "../logic/calendar";
import { getActiveTarget, getBaseTarget, formatAmount } from "../logic/targets";
import type { Household, Quest, QuestHint } from "../types";
import InventoryField from "./InventoryField";
import AiTag from "./ui/AiTag";
import SourceTag from "./ui/SourceTag";
import NextStepCard from "./NextStepCard";

type Props = {
  quest: Quest;
  onOpenPrint?: () => void;
  onOpenPlan?: () => void;
  onOpenCompetencies?: () => void;
};

function hintApplies(hint: QuestHint, h: Household): boolean {
  switch (hint.when) {
    case "pets":
      return h.pets;
    case "privateWell":
      return h.privateWell && h.housingType !== "lägenhet";
    case "children":
      return h.children > 0;
    case "prescriptionMedicine":
      return h.prescriptionMedicine;
  }
}

export default function QuestCard({ quest, onOpenPrint, onOpenPlan, onOpenCompetencies }: Props) {
  const { state, toggleQuest } = useApp();
  const done = state.completedQuestIds.includes(quest.id);
  const [justDone, setJustDone] = useState(false);
  // The next-step suggestion stays under the card until the quest is undone.
  const [showNext, setShowNext] = useState(false);

  useEffect(() => {
    if (!justDone) return;
    const t = setTimeout(() => setJustDone(false), 3000);
    return () => clearTimeout(t);
  }, [justDone]);

  const target = quest.targetId ? getActiveTarget(state, quest.targetId) : null;
  const base = quest.targetId ? getBaseTarget(state, quest.targetId) : null;
  const hints = (quest.hints ?? []).filter((h) => hintApplies(h, state.household));

  function handleToggle() {
    if (!done) {
      setJustDone(true);
      setShowNext(true);
    } else {
      setJustDone(false);
      setShowNext(false);
    }
    toggleQuest(quest.id);
  }

  return (
    <article
      className={`rounded-2xl border p-4 shadow-sm transition-colors ${
        done ? "border-forest-200 bg-forest-50" : "border-sand-200 bg-white"
      }`}
    >
      <p className="text-xs font-medium tracking-wide text-forest-700 uppercase">{quest.category}</p>
      <h3 className="mt-1 text-lg leading-snug font-semibold">{quest.title}</h3>
      <p className="mt-1 text-ink">{quest.description}</p>
      {quest.id === "q-mat-utan-el" && (
        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm text-amber-950">
          <p>
            <strong>Tillägg från Nära:</strong> {GRILL_WARNING}
          </p>
          <p className="mt-1 text-xs">
            Varningen för grill inomhus finns hos Ready Together. Garage, tält och balkong är Näras tillägg. Det är inte MCF:s text.
          </p>
        </div>
      )}

      {quest.scope === "collective" && (
        <p className="mt-2 flex items-center gap-1 text-sm text-ink-soft">
          <Users size={16} aria-hidden="true" /> Görs tillsammans med grannskapet
        </p>
      )}

      {hints.map((h) => (
        <p key={h.text} className="mt-2 rounded-lg bg-sand-100 p-2 text-sm">
          {h.text}{" "}
          {h.url && (
            <a href={h.url} target="_blank" rel="noreferrer" className="font-medium text-forest-700 underline">
              Läs mer hos MCF
            </a>
          )}
        </p>
      ))}

      {quest.targetId && target && base && (
        <div className="mt-3 rounded-xl border border-sand-200 bg-paper p-3">
          <p className="mb-2 text-sm">
            Ert mål: <strong>{formatAmount(target.value, base.unit)}</strong>
          </p>
          <InventoryField targetId={quest.targetId} />
        </div>
      )}

      {quest.action === "dayLocation" && (
        <div className="mt-3 rounded-xl border border-sand-200 bg-paper p-3">
          <p className="text-sm">
            Välj var var och en brukar vara (hem, jobb eller skola) under Min beredskap → Översikt → Redigera profil och gruppmedlemmar. Kartan visar sedan närmaste skyddsrum
            från MCF för varje plats.
          </p>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {quest.action === "print" && onOpenPrint && (
          <button type="button" onClick={onOpenPrint} className="btn-secondary">
            <Printer size={18} aria-hidden="true" /> Öppna utskriftsvyn
          </button>
        )}
        {quest.action === "plan" && onOpenPlan && (
          <button type="button" onClick={onOpenPlan} className="btn-secondary">
            <NotebookPen size={18} aria-hidden="true" /> Gå till Vår plan
          </button>
        )}
        {quest.action === "competencies" && onOpenCompetencies && (
          <button type="button" onClick={onOpenCompetencies} className="btn-secondary">
            <GraduationCap size={18} aria-hidden="true" /> Gå till Vem kan vad?
          </button>
        )}
        {quest.externalUrl && (
          <a href={quest.externalUrl} target="_blank" rel="noreferrer" className="btn-secondary">
            <ExternalLink size={18} aria-hidden="true" /> {quest.externalLabel ?? "Öppna"}
          </a>
        )}
      </div>

      {quest.mapEffect && (
        <p className="mt-3 flex items-start gap-2 text-sm text-ink-soft">
          <MapIcon size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {quest.mapEffect}
        </p>
      )}

      <details className="mt-3 rounded-lg bg-sand-100 px-3 py-2">
        <summary className="min-h-8 cursor-pointer font-medium">Varför är detta viktigt?</summary>
        <p className="mt-2">{quest.why}</p>
      </details>

      {quest.generated ? (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          {quest.generated.origin === "ai" ? (
            <AiTag label="AI-förslag" />
          ) : quest.generated.source === "MCF" ? (
            <SourceTag source="mcf" />
          ) : (
            <span className="inline-block rounded-full border border-sand-300 bg-sand-100 px-2 py-0.5 text-xs font-medium">Nära</span>
          )}
          <span>
            {quest.generated.origin === "ai"
              ? quest.generated.source === "AI-förslag"
                ? "Inte ett officiellt råd"
                : `Underlag: ${quest.generated.source}`
              : quest.generated.source === "MCF"
                ? "Officiellt råd från MCF"
                : `Förslag från appens regler · underlag: ${quest.generated.source}`}
            {quest.sourceTitle && ` · ${quest.sourceTitle}`}
            {quest.generated.linkedGap && quest.generated.origin === "ai" && ` · Kopplad till: ${quest.generated.linkedGap}`}
          </span>
        </p>
      ) : (
        <p className="mt-3 text-sm text-ink-soft">
          {quest.sourceType === "mcf" ? "Källa: MCF" : "Förslag från Nära"}
          {" · "}
          <a href={quest.sourceUrl} target="_blank" rel="noreferrer" className="text-forest-700 underline">
            {quest.sourceType === "mcf" ? quest.sourceTitle : `Bakgrund: ${quest.sourceTitle}`}
          </a>
        </p>
      )}

      <button
        type="button"
        onClick={handleToggle}
        aria-pressed={done}
        className={`mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-base font-semibold ${
          done
            ? "border border-forest-300 bg-white text-forest-800"
            : "bg-forest-600 text-white hover:bg-forest-700"
        }`}
      >
        {done ? (
          <>
            <Undo2 size={20} aria-hidden="true" /> Ångra
          </>
        ) : (
          <>
            <Check size={20} aria-hidden="true" /> Klar
          </>
        )}
      </button>

      {showNext && done && <NextStepCard doneTitle={quest.title} />}

      <div aria-live="polite">
        {justDone && done && (
          <p className="feedback-in mt-3 flex items-center justify-center gap-2 text-forest-800">
            <span className="check-pop flex h-7 w-7 items-center justify-center rounded-full bg-forest-600 text-white">
              <Check size={16} aria-hidden="true" />
            </span>
            Bra jobbat – ett steg närmare.
          </p>
        )}
      </div>
    </article>
  );
}
