import { useEffect, useRef, useState } from "react";
import { BarChart3, ClipboardList, Home, LayoutGrid, Printer, RotateCcw, Route, Trash2, type LucideIcon } from "lucide-react";
import PageHeader from "../components/PageHeader";
import HouseholdForm from "../components/HouseholdForm";
import TargetCard from "../components/TargetCard";
import QuestCard from "../components/QuestCard";
import PlanEditor from "../components/PlanEditor";
import ProfileSection from "../components/ProfileSection";
import TopGaps from "../components/TopGaps";
import TipsBox from "../components/TipsBox";
import AnalysisSection from "../components/AnalysisSection";
import ShoppingList from "../components/ShoppingList";
import ExerciseSection from "../components/ExerciseSection";
import PlanExercise from "../components/PlanExercise";
import { INTERVAL_ID } from "../components/ExerciseInterval";
import HomeAnalysisSection from "../components/HomeAnalysisSection";
import { scrollBelowTabs } from "../components/ui/scrollBelowTabs";
import ProgressRing from "../components/ui/ProgressRing";
import ProgressBar from "../components/ui/ProgressBar";
import HouseSection from "../components/HouseSection";
import { CATEGORIES, individualQuests } from "../data/quests";
import { getCompletedIndividualCount, getHouseholdProgress } from "../logic/progress";
import { customQuestToQuest } from "../logic/customQuests";
import { TARGET_IDS } from "../logic/targets";
import { hasOwnData } from "../logic/quickAnswers";
import { useApp } from "../state/AppStateContext";
import { useShowHouse } from "../state/AppearanceContext";
import { livesAlone } from "../logic/solo";

export type SubTab = "oversikt" | "hushall" | "analys" | "uppdrag" | "plan";

const SUB_TABS: { id: SubTab; label: string; icon: LucideIcon }[] = [
  { id: "oversikt", label: "Översikt", icon: LayoutGrid },
  { id: "hushall", label: "Hushåll", icon: Home },
  { id: "analys", label: "Analys", icon: BarChart3 },
  { id: "uppdrag", label: "Uppdrag", icon: ClipboardList },
  { id: "plan", label: "Plan och övning", icon: Route },
];

/** The chosen sub-tab survives switching main tabs (the page unmounts), but not a reload. */
const SUB_TAB_KEY = "nara-beredskap-flik";

function loadSubTab(): SubTab {
  try {
    const v = sessionStorage.getItem(SUB_TAB_KEY);
    return SUB_TABS.some((t) => t.id === v) ? (v as SubTab) : "oversikt";
  } catch {
    return "oversikt";
  }
}

type Props = { onOpenPrint: () => void; initialTab?: SubTab };

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 px-4 pb-8" aria-labelledby={id ? `${id}-h` : undefined}>
      <h2 id={id ? `${id}-h` : undefined} tabIndex={id ? -1 : undefined} className="mb-3 text-xl font-semibold text-forest-800">
        {title}
      </h2>
      {children}
    </section>
  );
}

function SubTabBar({ active, onSelect }: { active: SubTab; onSelect: (t: SubTab) => void }) {
  return (
    <div className="sticky top-0 z-10 mb-6 border-b border-sand-200 bg-paper/95 backdrop-blur">
      {/* Wraps instead of scrolling sideways, so every tab stays visible with large text. */}
      <div role="tablist" aria-label="Delar av Min beredskap" className="flex flex-wrap gap-2 px-4 py-2">
        {SUB_TABS.map(({ id, label, icon: Icon }) => {
          const selected = id === active;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`flik-${id}`}
              aria-selected={selected}
              aria-controls={`panel-${id}`}
              onClick={() => onSelect(id)}
              className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition-colors ${
                selected ? "bg-forest-600 text-white" : "border border-sand-300 bg-white text-ink hover:bg-forest-50"
              }`}
            >
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function PreparednessPage({ onOpenPrint, initialTab }: Props) {
  const [tab, setTab] = useState<SubTab>(() => initialTab ?? loadSubTab());
  const topRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);
  /** Set when a shortcut leads to a section further down on the next sub-tab. */
  const jumpTo = useRef<string | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(SUB_TAB_KEY, tab);
    } catch {
      // storage unavailable: the choice lasts until the page closes
    }
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // A section's heading, or else an element with exactly that id.
    const heading = jumpTo.current ? (document.getElementById(`${jumpTo.current}-h`) ?? document.getElementById(jumpTo.current)) : null;
    jumpTo.current = null;
    if (heading) {
      scrollBelowTabs(heading, "auto");
      heading.focus({ preventScroll: true });
      return;
    }
    topRef.current?.scrollIntoView({ block: "start" });
  }, [tab]);

  return (
    <div>
      <div ref={topRef} />
      <PageHeader title="Min beredskap" subtitle="Ett steg i taget. Det du fyller i sparas på den här enheten. Bara det du skickar till AI:n lämnar telefonen." />
      <SubTabBar active={tab} onSelect={setTab} />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`flik-${tab}`}>
        {tab === "oversikt" && (
          <OverviewPanel
            onSelect={setTab}
            onOpenPrint={onOpenPrint}
            onOpenShoppingList={() => {
              jumpTo.current = "inkopslista";
              setTab("analys");
            }}
            onOpenQuests={() => {
              jumpTo.current = "uppdrag";
              setTab("uppdrag");
            }}
            onChangeInterval={() => {
              jumpTo.current = INTERVAL_ID;
              setTab("plan");
            }}
          />
        )}
        {tab === "hushall" && <HouseholdPanel />}
        {tab === "analys" && <AnalysisPanel />}
        {tab === "uppdrag" && <QuestsPanel onOpenPrint={onOpenPrint} onOpenPlan={() => setTab("plan")} />}
        {tab === "plan" && <PlanPanel onOpenPrint={onOpenPrint} />}
      </div>
    </div>
  );
}

/** Progress, the drawn home, AI tips, profile, what matters most, and shortcuts to the other sub-tabs. */
function OverviewPanel({
  onSelect,
  onOpenPrint,
  onOpenShoppingList,
  onOpenQuests,
  onChangeInterval,
}: {
  onSelect: (t: SubTab) => void;
  onOpenPrint: () => void;
  onOpenShoppingList: () => void;
  onOpenQuests: () => void;
  onChangeInterval: () => void;
}) {
  const { state, resetDemo, deleteAllData } = useApp();
  const progress = getHouseholdProgress(state);
  const doneCount = getCompletedIndividualCount(state);
  const showHouse = useShowHouse();
  // Decided once, when the panel opens. Otherwise the layout would jump when the first interview answer is saved.
  const [houseFirst, setHouseFirst] = useState(() => hasOwnData(state));
  // "Börja om från början" gives a new house: power on, rows closed.
  const [houseRun, setHouseRun] = useState(0);
  const house = showHouse && (
    <Section id="hem" title={livesAlone(state) ? "Mitt hem" : "Vårt hem"}>
      <HouseSection key={houseRun} onOpenShoppingList={onOpenShoppingList} onOpenQuests={onOpenQuests} onChangeInterval={onChangeInterval} />
    </Section>
  );

  return (
    <>
      <div className="mx-4 mb-8 flex items-center gap-4 rounded-2xl bg-forest-50 p-4">
        <ProgressRing value={progress.total} label="Hushållets förberedelser" />
        <div>
          <p className="font-semibold text-forest-900">
            {doneCount} av {individualQuests.length} uppdrag klara
          </p>
          <p className="text-sm text-ink-soft">Delvis inventerade förråd räknas också in.</p>
        </div>
      </div>

      {houseFirst && house}

      <Section title={hasOwnData(state) ? "Vår profil" : "Kom igång"}>
        <ProfileSection />
      </Section>

      {!houseFirst && house}

      {hasOwnData(state) && (
        <Section id="viktigast" title="Viktigast just nu">
          <TopGaps />
        </Section>
      )}

      <TipsBox where="beredskap" />

      <Section title="Gå vidare">
        <div className="grid grid-cols-2 gap-2">
          {SUB_TABS.filter((t) => t.id !== "oversikt").map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className="flex min-h-12 items-center gap-2 rounded-xl border border-sand-300 bg-white px-3 text-left font-medium text-ink hover:bg-forest-50"
            >
              <Icon size={18} aria-hidden="true" className="shrink-0 text-forest-700" />
              {label}
            </button>
          ))}
        </div>
      </Section>

      <div className="space-y-3 px-4 pb-10">
        <PrintButton onOpenPrint={onOpenPrint} />
        <button
          type="button"
          onClick={() => {
            if (!confirm("Börja om från början? Det du har fyllt i försvinner.")) return;
            resetDemo();
            setHouseFirst(false);
            setHouseRun((n) => n + 1);
          }}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-sand-300 bg-white font-medium text-ink"
        >
          <RotateCcw size={18} aria-hidden="true" /> Börja om från början
        </button>
        <button
          type="button"
          onClick={() => {
            if (
              confirm(
                "Radera ALL sparad data på den här enheten? Profil, förråd, plan, uppgifter, samtycke och AI-läge tas bort och appen laddas om. Det går inte att ångra.",
              )
            ) {
              deleteAllData();
            }
          }}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-red-300 bg-white font-medium text-red-800"
        >
          <Trash2 size={18} aria-hidden="true" /> Radera all data
        </button>
      </div>
    </>
  );
}

/** Who lives here, and the household's targets (water, food, cash ...). */
function HouseholdPanel() {
  const solo = livesAlone(useApp().state);
  return (
    <>
      <Section title={solo ? "Mitt hushåll" : "Vårt hushåll"}>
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
    </>
  );
}

function AnalysisPanel() {
  return (
    <>
      <Section id="analys" title="Analys av er hemberedskap">
        <AnalysisSection />
      </Section>

      <Section id="inkopslista" title="Inköpslista">
        <ShoppingList />
      </Section>

      <Section id="bostadsanalys" title="Bostadsanalys">
        <HomeAnalysisSection />
      </Section>
    </>
  );
}

/** Tasks from the analysis, plan, exercises and the guide, then the fixed quests per category. */
function QuestsPanel({ onOpenPrint, onOpenPlan }: { onOpenPrint: () => void; onOpenPlan: () => void }) {
  const { state, update } = useApp();
  const progress = getHouseholdProgress(state);

  return (
    <>
      {state.customQuests.length > 0 && (
        <Section title="Uppgifter från analysen">
          <p className="mb-3 text-ink-soft">Här samlas också uppgifter från planen, övningar och AI-guiden.</p>
          <div className="space-y-3">
            {state.customQuests.map((q) => (
              <div key={q.id}>
                <QuestCard quest={customQuestToQuest(q)} />
                <button
                  type="button"
                  onClick={() =>
                    update((s) => ({
                      ...s,
                      customQuests: s.customQuests.filter((c) => c.id !== q.id),
                      completedQuestIds: s.completedQuestIds.filter((id) => id !== q.id),
                    }))
                  }
                  className="mt-1 min-h-11 px-2 text-sm font-medium text-ink-soft underline underline-offset-2"
                >
                  Ta bort uppgiften
                </button>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section id="uppdrag" title="Uppdrag">
        <div className="space-y-8">
          {CATEGORIES.map((cat) => {
            const qs = individualQuests.filter((q) => q.category === cat);
            const p = progress.byCategory[cat];
            return (
              <div key={cat}>
                <div className="mb-3">
                  <div className="mb-1 flex items-baseline justify-between">
                    <h3 className="text-lg font-semibold">{cat}</h3>
                    <span className="text-sm text-ink-soft">{Math.round((p.done / p.total) * 100)} %</span>
                  </div>
                  <ProgressBar value={p.done / p.total} label={`Framsteg ${cat}`} size="sm" />
                </div>
                <div className="space-y-3">
                  {qs.map((q) => (
                    <QuestCard key={q.id} quest={q} onOpenPrint={onOpenPrint} onOpenPlan={onOpenPlan} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Section>
    </>
  );
}

function PlanPanel({ onOpenPrint }: { onOpenPrint: () => void }) {
  return (
    <>
      <Section id="var-plan" title="Vår plan">
        <PlanEditor />
      </Section>

      <Section id="ova" title="Öva en kris">
        <ExerciseSection />
        <div className="mt-4 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
          <PlanExercise />
        </div>
      </Section>

      <div className="px-4 pb-10">
        <PrintButton onOpenPrint={onOpenPrint} />
      </div>
    </>
  );
}

function PrintButton({ onOpenPrint }: { onOpenPrint: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpenPrint}
      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-forest-600 font-semibold text-white hover:bg-forest-700"
    >
      <Printer size={20} aria-hidden="true" /> Skriv ut min plan
    </button>
  );
}
