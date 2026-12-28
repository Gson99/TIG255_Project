import { Loader2, Lock, Plus, Sparkles, Trash2 } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { suggestPlanText } from "../logic/aiSuggest";
import { AGREEMENT_SUGGESTION, MCF_SHELTER_LINE } from "../logic/plan";
import { isPlanTemplate, isSolo, planTemplateFor } from "../logic/solo";
import type { GroupPlan } from "../types";
import AiTag from "./ui/AiTag";
import SourceTag from "./ui/SourceTag";
import PlanGaps from "./PlanGaps";
import PlanPlaceField from "./PlanPlaceField";
import SuggestionCard from "./SuggestionCard";

const INPUT = "min-h-11 w-full rounded-lg border border-sand-300 bg-white px-3";

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-t border-sand-200 pt-3 first:border-t-0 first:pt-0">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function TextArea({ label, value, onChange, rows = 2 }: { label: string; value: string; onChange: (v: string) => void; rows?: number }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm text-ink-soft">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        className="w-full rounded-xl border border-sand-300 bg-paper p-3 text-base leading-relaxed"
      />
    </div>
  );
}

function RowInput({ label, value, onChange, placeholder, list }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; list?: string }) {
  const id = useId();
  return (
    <div className="min-w-0 flex-1">
      <label htmlFor={id} className="mb-1 block text-xs text-ink-soft">
        {label}
      </label>
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} list={list} className={INPUT} />
    </div>
  );
}

/** "Vår plan": the group's structured plan (spec 4.3). Saved automatically on this device. */
export default function PlanEditor() {
  const { state, update, setPlan } = useApp();
  const ai = useAi();
  const notesId = useId();
  const suggestionId = useId();
  const membersListId = useId();
  const plan = state.plan;
  const patch = (p: Partial<GroupPlan>) => update((s) => ({ ...s, plan: { ...s.plan, ...p } }));
  const memberNames = state.profile.members.map((m) => m.name.trim()).filter(Boolean);
  const solo = isSolo(state);
  const template = planTemplateFor(state);
  const notes = isPlanTemplate(state.householdPlan) ? template : state.householdPlan;

  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);

  async function askAi() {
    if (!ai.suggestModel) return;
    setPending(true);
    setFailed(false);
    setDraft(null);
    const text = await suggestPlanText(state.householdPlan, ai.suggestModel);
    if (text) setDraft(text);
    else setFailed(true);
    setPending(false);
  }

  return (
    <div className="space-y-4">
      <div className="space-y-4 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
        <p className="text-sm text-ink-soft">Fyll i det ni har kommit överens om. Allt är valfritt och sparas automatiskt på den här enheten.</p>
        <datalist id={membersListId}>
          {memberNames.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>

        <Block title="Vid flyglarm">
          <p className="flex items-start gap-2 rounded-xl bg-forest-50 p-3 font-medium text-forest-900">
            <Lock size={18} className="mt-1 shrink-0" aria-hidden="true" />
            <span>
              {MCF_SHELTER_LINE}
              <span className="mt-1 flex items-center gap-2 text-xs font-normal text-forest-700">
                <SourceTag source="mcf" /> Fast text, MCF:s råd (Skyddsrum, Hesa Fredrik)
              </span>
            </span>
          </p>
          <TextArea
            label={solo ? "Din egen överenskommelse (valfri)" : "Gruppens egen överenskommelse (valfri)"}
            value={plan.shelterAgreement}
            onChange={(v) => patch({ shelterAgreement: v })}
          />
          {plan.shelterAgreement.trim() !== AGREEMENT_SUGGESTION && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
              <AiTag label="AI-förslag" />
              <p className="mt-1">{AGREEMENT_SUGGESTION}</p>
              <p className="mt-1 text-xs text-ink-soft">Ett förslag från Nära, inte ett råd från MCF. Gruppen bestämmer själv.</p>
              <button type="button" onClick={() => patch({ shelterAgreement: AGREEMENT_SUGGESTION })} className="btn-secondary mt-2">
                Använd förslaget
              </button>
            </div>
          )}
        </Block>

        <Block title="Jag är okej">
          <TextArea label="Hur säger vi att vi är okej?" value={plan.okayHow} onChange={(v) => patch({ okayHow: v })} />
          <TextArea
            label="Vad gör vi om mobilnätet inte fungerar?"
            value={plan.networkDown}
            onChange={(v) => patch({ networkDown: v })}
          />
          <p className="text-xs text-ink-soft">Mobilnät och internet kan sluta fungera i en kris (MCF). Knappen Jag är okej finns under Gemenskap.</p>
        </Block>

        <Block title={solo ? "Vem hör du av dig till, och när?" : "Vem hör av sig till vem, och när?"}>
          {plan.contacts.length === 0 && <p className="text-sm text-ink-soft">Inga rader än. Skriv till exempel: Anna hör av sig till morfar, varje kväll kl. 18.</p>}
          <ul className="space-y-3">
            {plan.contacts.map((c, i) => (
              <li key={i} className="flex flex-wrap items-end gap-2 rounded-xl bg-paper p-2">
                <RowInput
                  label="Vem"
                  value={c.who}
                  list={membersListId}
                  onChange={(v) => patch({ contacts: plan.contacts.map((x, j) => (j === i ? { ...x, who: v } : x)) })}
                />
                <RowInput
                  label="Hör av sig till"
                  value={c.contacts}
                  list={membersListId}
                  onChange={(v) => patch({ contacts: plan.contacts.map((x, j) => (j === i ? { ...x, contacts: v } : x)) })}
                />
                <RowInput
                  label="När"
                  value={c.when}
                  placeholder="t.ex. varje kväll kl. 18"
                  onChange={(v) => patch({ contacts: plan.contacts.map((x, j) => (j === i ? { ...x, when: v } : x)) })}
                />
                <button
                  type="button"
                  aria-label="Ta bort raden"
                  onClick={() => patch({ contacts: plan.contacts.filter((_, j) => j !== i) })}
                  className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:bg-sand-100"
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => patch({ contacts: [...plan.contacts, { who: "", contacts: "", when: "" }] })} className="btn-secondary">
            <Plus size={16} aria-hidden="true" /> Lägg till rad
          </button>
        </Block>

        <Block title={solo ? "Var möter du dina närmaste efteråt?" : "Mötesplats efteråt"}>
          <p className="text-sm text-ink-soft">Mötesplatsen gäller efteråt, inte under flyglarmet. Då går var och en till närmaste skydd där hen är.</p>
          <PlanPlaceField label="Mötesplats" value={plan.meetingPlace} onChange={(p) => patch({ meetingPlace: p })} />
          <PlanPlaceField label="Reservmötesplats" value={plan.backupPlace} onChange={(p) => patch({ backupPlace: p })} />
          <TextArea
            label="Vad gör vi om mötesplatsen inte går att nå?"
            value={plan.ifMeetingUnreachable}
            onChange={(v) => patch({ ifMeetingUnreachable: v })}
          />
        </Block>

        {!solo && (
        <Block title="Vem gör vad?">
          <ul className="space-y-3">
            {plan.responsibilities.map((r, i) => (
              <li key={i} className="flex flex-wrap items-end gap-2 rounded-xl bg-paper p-2">
                <RowInput
                  label="Vem"
                  value={r.person}
                  list={membersListId}
                  onChange={(v) => patch({ responsibilities: plan.responsibilities.map((x, j) => (j === i ? { ...x, person: v } : x)) })}
                />
                <RowInput
                  label="Ansvarar för"
                  value={r.task}
                  placeholder="t.ex. vatten, radio"
                  onChange={(v) => patch({ responsibilities: plan.responsibilities.map((x, j) => (j === i ? { ...x, task: v } : x)) })}
                />
                <button
                  type="button"
                  aria-label="Ta bort raden"
                  onClick={() => patch({ responsibilities: plan.responsibilities.filter((_, j) => j !== i) })}
                  className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:bg-sand-100"
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => patch({ responsibilities: [...plan.responsibilities, { person: "", task: "" }] })} className="btn-secondary">
            <Plus size={16} aria-hidden="true" /> Lägg till rad
          </button>
        </Block>
        )}

        <Block title="Var finns viktiga papper?">
          <TextArea label="Så att alla i gruppen hittar dem (MCF, Utrymning)" value={plan.papersLocation} onChange={(v) => patch({ papersLocation: v })} />
        </Block>
      </div>

      <div className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
        <h3 className="font-semibold">Luckor i planen</h3>
        <PlanGaps />
      </div>

      <details className="rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
        <summary className="min-h-8 cursor-pointer font-semibold">Egna anteckningar (fri text)</summary>
        <div className="mt-3 space-y-3">
          <label htmlFor={notesId} className="block text-sm text-ink-soft">
            Här finns det ni skrev i planen tidigare. Texten följer med till utskriften.
          </label>
          <textarea
            id={notesId}
            value={notes}
            onChange={(e) => setPlan(e.target.value)}
            rows={10}
            className="w-full rounded-xl border border-sand-300 bg-paper p-3 text-base leading-relaxed"
          />
          {ai.suggestModel && (
            <button
              type="button"
              onClick={askAi}
              disabled={pending || isPlanTemplate(state.householdPlan)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 text-sm font-medium text-sky-900 disabled:opacity-60"
            >
              {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
              {pending ? "Tänker …" : "Hjälp mig formulera"}
            </button>
          )}
          {failed && (
            <p className="rounded-lg bg-sand-100 p-2 text-sm" role="status">
              Förslaget kunde inte tas fram. Din text är oförändrad.
            </p>
          )}
          {draft !== null && (
            <SuggestionCard
              acceptLabel="Använd texten"
              rejectLabel="Behåll min text"
              onAccept={() => {
                setPlan(draft);
                setDraft(null);
              }}
              onReject={() => setDraft(null)}
            >
              <label htmlFor={suggestionId} className="mb-1 block text-sm">
                Förslag – redigera gärna innan du använder det.
              </label>
              <textarea
                id={suggestionId}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={10}
                className="w-full rounded-lg border border-sky-200 bg-white p-2 text-base"
              />
            </SuggestionCard>
          )}
          {!isPlanTemplate(state.householdPlan) && (
            <button
              type="button"
              onClick={() => {
                if (confirm("Vill du börja om med den tomma mallen?")) setPlan(template);
              }}
              className="min-h-11 text-sm font-medium text-forest-700 underline-offset-2 hover:underline"
            >
              Börja om med mallen
            </button>
          )}
        </div>
      </details>
    </div>
  );
}
