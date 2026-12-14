import { useId, useState } from "react";
import { Check, HandHeart, Plus, Trash2, Users } from "lucide-react";
import PageHeader from "../components/PageHeader";
import OkayCard from "../components/OkayCard";
import QuestCard from "../components/QuestCard";
import VemKanVadSection from "../components/VemKanVadSection";
import ProgressBar from "../components/ui/ProgressBar";
import { community, competencies, locationName, RESOURCE_TYPES } from "../data/community";
import { collectiveQuests } from "../data/quests";
import {
  countShared,
  getAllResources,
  getAreaSummary,
  getCommunityProgress,
  looksLikeAddress,
  withdrawAllShared,
} from "../logic/community";
import { useApp } from "../state/AppStateContext";
import type { ResourceType } from "../types";

const SHARED_LABEL = "Delas med grannskapet";

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-4 px-4 pb-8">
      <h2 id={`${id}-h`} className="mb-3 text-xl font-semibold text-forest-800">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="rounded-xl bg-white p-3 text-center shadow-sm">
      <p className="text-2xl font-semibold text-forest-800">{value}</p>
      <p className="text-xs text-ink-soft">{label}</p>
    </div>
  );
}

function ResourceForm() {
  const { addResource } = useApp();
  const ids = { name: useId(), type: useId(), loc: useId() };
  const [name, setName] = useState("");
  const [type, setType] = useState<ResourceType>("matlagning");
  const [locationId, setLocationId] = useState(community.locations[0].id);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || looksLikeAddress(name)) return;
        addResource({ name: name.trim(), type, locationId });
        setName("");
      }}
      className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm"
    >
      <h3 className="font-semibold">Dela en resurs</h3>
      <div>
        <label htmlFor={ids.name} className="mb-1 block text-sm text-ink-soft">
          Vad vill du dela?
        </label>
        <input
          id={ids.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="t.ex. Gasolkök"
          className="min-h-11 w-full rounded-lg border border-sand-300 bg-white px-3"
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={ids.type} className="mb-1 block text-sm text-ink-soft">
            Typ
          </label>
          <select
            id={ids.type}
            value={type}
            onChange={(e) => setType(e.target.value as ResourceType)}
            className="min-h-11 w-full rounded-lg border border-sand-300 bg-white px-2"
          >
            {RESOURCE_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={ids.loc} className="mb-1 block text-sm text-ink-soft">
            Var finns den?
          </label>
          <select
            id={ids.loc}
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-sand-300 bg-white px-2"
          >
            {community.locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {looksLikeAddress(name) && (
        <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900" role="status">
          Det ser ut som en adress eller ett telefonnummer. Skriv inte det här. Välj en plats i listan i stället.
        </p>
      )}
      <p className="text-xs text-ink-soft">
        {SHARED_LABEL}. Frivilligt – du kan ta bort den när du vill. Skriv inte din adress eller andra personuppgifter.
      </p>
      <button
        type="submit"
        disabled={!name.trim() || looksLikeAddress(name)}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-forest-600 font-semibold text-white disabled:opacity-50"
      >
        <Plus size={18} aria-hidden="true" /> Dela resurs
      </button>
    </form>
  );
}

export default function CommunityPage() {
  const { state, update, toggleCompetency, removeResource } = useApp();
  const progress = getCommunityProgress(state);
  const area = getAreaSummary(state);
  const resources = getAllResources(state);
  const competencyTotal = Object.values(progress.competencies).reduce((a, b) => a + b, 0);

  function openCompetencies() {
    document.getElementById("vem-kan-vad")?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <div>
      <PageHeader title="Gemenskap" subtitle="Det ni kan göra tillsammans i grannskapet." />

      <Section id="jag-ar-okej" title="Jag är okej">
        <OkayCard />
      </Section>

      <Section id="oversikt" title={community.name}>
        <div className="rounded-2xl bg-forest-50 p-4">
          <p className="flex items-center gap-2 text-ink">
            <Users size={18} aria-hidden="true" /> {community.members.length} medlemmar och du
          </p>
          <p className="mt-1 text-xs text-ink-soft">Medlemmarna är simulerade. De visas bara med förnamn eller lägenhetsnummer.</p>

          <div className="mt-4">
            <div className="mb-1 flex justify-between text-sm">
              <span>Gemensamma uppdrag</span>
              <span>
                {progress.collectiveDone} av {progress.collectiveTotal}
              </span>
            </div>
            <ProgressBar value={progress.collectiveDone / progress.collectiveTotal} label="Gemensamma uppdrag" />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <Stat value={progress.resourceCount} label="delade resurser" />
            <Stat value={competencyTotal} label="delade kompetenser" />
            <Stat value={area.preparations} label="förberedelser i kvarteret" />
          </div>
        </div>
      </Section>

      <Section id="var-grupp-kan" title="Vem kan vad i vår grupp?">
        <VemKanVadSection />
      </Section>

      <Section id="hjalp-naromradet" title="Hjälp i närområdet">
        <div className="space-y-2 rounded-2xl border border-sand-200 bg-white p-4 text-sm">
          <p>
            MCF skriver att grannar är en viktig del av civilförsvaret och föreslår att grannar frågar sig: Vad kan var och en? Hur kan vi
            hjälpas åt? (MCF, Grannsamarbete)
          </p>
          <ul className="list-disc space-y-1 pl-5 text-ink-soft">
            <li>Det är helt frivilligt att dela något. Du kan använda appen utan att dela.</li>
            <li>Grannarna här är påhittade demodata. Inget du delar skickas till riktiga grannar.</li>
            <li>Appen visar inga exakta adresser. Du väljer en gemensam plats, till exempel gården.</li>
            <li>Du kan dra tillbaka ett erbjudande när du vill.</li>
          </ul>
          <p aria-live="polite">
            {countShared(state) === 0
              ? "Du delar just nu ingenting."
              : `Du delar just nu ${state.sharedResources.length} resurs(er) och ${state.sharedCompetencyIds.length} kompetens(er).`}
          </p>
          {countShared(state) > 0 && (
            <button type="button" onClick={() => update(withdrawAllShared)} className="btn-secondary">
              Dra tillbaka allt jag delar
            </button>
          )}
        </div>
      </Section>

      <Section id="vem-kan-vad" title="Vem kan vad bland grannar?">
        <p className="mb-3 text-ink-soft">
          Bygger på MCF:s förslag om kunskapsinventering bland grannar. Antal visas, aldrig namn.
        </p>
        <ul className="grid grid-cols-1 gap-2">
          {competencies.map((c) => {
            const mine = state.sharedCompetencyIds.includes(c.id);
            const count = progress.competencies[c.id] ?? 0;
            return (
              <li
                key={c.id}
                className={`rounded-2xl border p-3 ${mine ? "border-forest-300 bg-forest-50" : "border-sand-200 bg-white"}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{c.name}</p>
                    <p className="text-sm text-ink-soft">
                      {count} {count === 1 ? "granne" : "grannar"}
                    </p>
                    {c.sourceType === "nara" && (
                      <span className="mt-1 inline-block rounded-full bg-sand-100 px-2 py-0.5 text-xs">Förslag från Nära</span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-pressed={mine}
                    onClick={() => toggleCompetency(c.id)}
                    className={`flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-3 text-sm font-medium ${
                      mine ? "bg-forest-600 text-white" : "border border-forest-300 bg-white text-forest-800"
                    }`}
                  >
                    {mine && <Check size={16} aria-hidden="true" />}
                    Jag kan bidra med detta
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-ink-soft">{SHARED_LABEL}. Frivilligt.</p>
      </Section>

      <Section id="delade-resurser" title="Delade resurser">
        <ul className="mb-4 space-y-2">
          {resources.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-xl border border-sand-200 bg-white p-3">
              <HandHeart size={20} className="shrink-0 text-forest-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{r.name}</p>
                <p className="text-sm text-ink-soft">
                  {RESOURCE_TYPES.find((t) => t.id === r.type)?.label} · {locationName(r.locationId)} · {r.ownerLabel}
                </p>
              </div>
              {r.isMine && (
                <button
                  type="button"
                  onClick={() => removeResource(r.id)}
                  aria-label={`Ta bort ${r.name}`}
                  className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:bg-sand-100"
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <ResourceForm />
      </Section>

      <Section id="gemensamma-uppdrag" title="Gemensamma uppdrag">
        <p className="mb-3 text-ink-soft">
          I prototypen markerar du uppdragen som klara för hela grannskapets räkning.
        </p>
        <div className="space-y-3">
          {collectiveQuests.map((q) => (
            <QuestCard key={q.id} quest={q} onOpenCompetencies={openCompetencies} />
          ))}
        </div>
      </Section>
    </div>
  );
}
