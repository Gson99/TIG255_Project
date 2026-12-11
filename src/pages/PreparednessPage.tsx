import { Printer, RotateCcw } from "lucide-react";
import PageHeader from "../components/PageHeader";
import HouseholdForm from "../components/HouseholdForm";
import TargetCard from "../components/TargetCard";
import QuestCard from "../components/QuestCard";
import PlanEditor from "../components/PlanEditor";
import ProgressRing from "../components/ui/ProgressRing";
import ProgressBar from "../components/ui/ProgressBar";
import { CATEGORIES, individualQuests } from "../data/quests";
import { getCompletedIndividualCount, getHouseholdProgress } from "../logic/progress";
import { TARGET_IDS } from "../logic/targets";
import { useApp } from "../state/AppStateContext";

type Props = { onOpenPrint: () => void };

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 px-4 pb-8" aria-labelledby={id ? `${id}-h` : undefined}>
      <h2 id={id ? `${id}-h` : undefined} className="mb-3 text-xl font-semibold text-forest-800">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function PreparednessPage({ onOpenPrint }: Props) {
  const { state, resetDemo } = useApp();
  const progress = getHouseholdProgress(state);
  const doneCount = getCompletedIndividualCount(state);

  function openPlan() {
    document.getElementById("var-plan")?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <div>
      <PageHeader title="Min beredskap" subtitle="Ett steg i taget. Allt sparas bara på den här enheten." />

      <div className="mx-4 mb-8 flex items-center gap-4 rounded-2xl bg-forest-50 p-4">
        <ProgressRing value={progress.total} label="Hushållets förberedelser" />
        <div>
          <p className="font-semibold text-forest-900">
            {doneCount} av {individualQuests.length} uppdrag klara
          </p>
          <p className="text-sm text-ink-soft">Delvis inventerade förråd räknas också in.</p>
        </div>
      </div>

      <Section title="Vårt hushåll">
        <HouseholdForm />
      </Section>

      <Section title="Hushållets mål">
        <p className="mb-3 text-ink-soft">
          Grundvärdena bygger på MCF:s råd. Ni bestämmer själva – justera efter ert hushåll.
        </p>
        <div className="space-y-3">
          {TARGET_IDS.map((id) => (
            <TargetCard key={id} targetId={id} />
          ))}
        </div>
      </Section>

      <Section title="Uppdrag">
        <div className="space-y-8">
          {CATEGORIES.map((cat) => {
            const qs = individualQuests.filter((q) => q.category === cat);
            const p = progress.byCategory[cat];
            return (
              <div key={cat}>
                <div className="mb-3">
                  <div className="mb-1 flex items-baseline justify-between">
                    <h3 className="text-lg font-semibold">{cat}</h3>
                    <span className="text-sm text-ink-soft">
                      {Math.round((p.done / p.total) * 100)} %
                    </span>
                  </div>
                  <ProgressBar value={p.done / p.total} label={`Framsteg ${cat}`} size="sm" />
                </div>
                <div className="space-y-3">
                  {qs.map((q) => (
                    <QuestCard key={q.id} quest={q} onOpenPrint={onOpenPrint} onOpenPlan={openPlan} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <Section id="var-plan" title="Vår plan">
        <PlanEditor />
      </Section>

      <div className="space-y-3 px-4 pb-10">
        <button
          type="button"
          onClick={onOpenPrint}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-forest-600 font-semibold text-white hover:bg-forest-700"
        >
          <Printer size={20} aria-hidden="true" /> Skriv ut min plan
        </button>
        <button
          type="button"
          onClick={() => {
            if (confirm("Återställ all demodata? Det du har fyllt i försvinner.")) resetDemo();
          }}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-sand-300 bg-white font-medium text-ink"
        >
          <RotateCcw size={18} aria-hidden="true" /> Återställ demodata
        </button>
      </div>
    </div>
  );
}
