import { useState } from "react";
import { Check, ListPlus, Loader2, Plus, Sparkles } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { newId } from "../logic/profile";
import { applyPlanChanges } from "../logic/plan";
import { RT_NOTE, SHARING_NOTE, summarizeVemKanVad, vemKanVadPlanPatch, type InventoryItem, type MissingItem } from "../logic/vemKanVad";
import { runAiVemKanVad, type VemKanVadResult } from "../logic/vemKanVadRunner";
import type { GroupMember } from "../types";
import MemberSkillsEditor from "./MemberSkillsEditor";
import SuggestionCard from "./SuggestionCard";
import AiTag from "./ui/AiTag";
import SourceLabelTag from "./ui/SourceLabelTag";

function Have({ title, items }: { title: string; items: InventoryItem[] }) {
  return (
    <div>
      <p className="text-sm font-medium">{title}</p>
      {items.length === 0 ? (
        <p className="text-sm text-ink-soft">Ingen har angett något än.</p>
      ) : (
        <ul className="space-y-1">
          {items.map((i) => (
            <li key={i.label} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{i.label}</span>
              <span className="text-ink-soft">{i.who.join(", ")}</span>
              <SourceLabelTag label={i.source} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Missing({ title, items }: { title: string; items: MissingItem[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="text-sm font-medium">{title}</p>
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.label} className="flex flex-wrap items-center gap-2 text-sm">
            <span>{i.label}</span>
            <SourceLabelTag label={i.source} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "Vem kan vad i vår grupp?" Per-member profile, summary and task schedule (rule-based), plus the AI on request. */
export default function VemKanVadSection() {
  const { state, update } = useApp();
  const ai = useAi();
  const summary = summarizeVemKanVad(state);
  const [busy, setBusy] = useState(false);
  const [aiResult, setAiResult] = useState<VemKanVadResult | null>(null);
  const [planMsg, setPlanMsg] = useState<string | null>(null);
  const [aiApplied, setAiApplied] = useState(false);

  const setMember = (m: GroupMember) => update((s) => ({ ...s, profile: { ...s.profile, members: s.profile.members.map((x) => (x.id === m.id ? m : x)) } }));
  const addMember = () => update((s) => ({ ...s, profile: { ...s.profile, members: [...s.profile.members, { id: newId(), name: "", places: [] }] } }));

  function addToPlan(patch: Record<string, unknown>, set: (msg: string) => void) {
    const { applied } = applyPlanChanges(state, patch);
    update((s) => applyPlanChanges(s, patch).state);
    set(applied.length > 0 ? `Lade till ${applied.length} rader i Vår plan (Min beredskap, fliken Plan och övning). Du kan ändra dem där.` : "Allt fanns redan i planen.");
  }

  async function askServer() {
    setBusy(true);
    setAiApplied(false);
    setAiResult(await runAiVemKanVad(ai.adapter, state));
    setBusy(false);
  }

  const rulePatch = vemKanVadPlanPatch(summary.schedule);
  const aiPatch = aiResult?.result
    ? vemKanVadPlanPatch(aiResult.result.schedule.map((r) => ({ task: r.task, assignee: r.assignee, when: r.when, checkOn: undefined })))
    : null;

  return (
    <div className="space-y-4">
      <p className="text-ink-soft">
        Skriv vad var och en i gruppen kan och har, så ser ni vad som finns och vad som saknas. MCF föreslår att man frågar: Vilka bor här? Vad kan var och en? Hur kan vi hjälpas åt?
      </p>
      <p className="rounded-xl bg-forest-50 p-3 text-sm">{SHARING_NOTE}</p>

      <div className="space-y-2">
        {summary.members.length === 0 && (
          <p className="rounded-xl border border-sand-200 bg-white p-3 text-sm">Ingen är tillagd än. Lägg till personerna i er grupp, så kan ni fylla i vad var och en kan och har.</p>
        )}
        {state.profile.members.map((m) => {
          const view = summary.members.find((v) => v.id === m.id);
          return (
            <details key={m.id} className="rounded-xl border border-sand-200 bg-white p-3" open={m.name.trim() === ""}>
              <summary className="min-h-8 cursor-pointer font-medium">
                {m.name.trim() || "Ny person"}
                <span className="ml-2 text-sm font-normal text-ink-soft">
                  {view?.share === "nej" ? "vill inte dela" : view && view.skills.length + view.things.length > 0 ? `${view.skills.length + view.things.length} angivna` : "inget angivet"}
                </span>
              </summary>
              <div className="mt-3 space-y-3">
                <label className="block">
                  <span className="mb-1 block text-sm text-ink-soft">Namn eller roll</span>
                  <input value={m.name} onChange={(e) => setMember({ ...m, name: e.target.value })} className="min-h-11 w-full rounded-lg border border-sand-300 bg-white px-3 text-base" />
                </label>
                <MemberSkillsEditor member={m} onChange={setMember} />
              </div>
            </details>
          );
        })}
        <button type="button" onClick={addMember} className="btn-secondary">
          <Plus size={18} aria-hidden="true" /> Lägg till person
        </button>
      </div>

      <section aria-labelledby="vkv-summary" className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
        <h3 id="vkv-summary" className="flex flex-wrap items-center gap-2 font-semibold">
          Sammanställning
          <span className="rounded-full bg-sand-100 px-2 py-0.5 text-xs font-normal">Sammanställt från er profil, ingen AI</span>
        </h3>

        <dl className="space-y-2 text-sm">
          {summary.questions.map((q) => (
            <div key={q.question}>
              <dt className="flex flex-wrap items-center gap-2 font-medium">
                {q.question} <SourceLabelTag label={q.source} />
              </dt>
              <dd className="text-ink-soft">{q.answer}</dd>
            </div>
          ))}
        </dl>

        {summary.notSharing.length > 0 && (
          <p className="text-sm text-ink-soft">{summary.notSharing.join(", ")} vill inte dela. Inget om dem används här och de får inga uppgifter föreslagna.</p>
        )}

        {summary.noData ? (
          <p className="rounded-xl bg-sand-100 p-3 text-sm">Ingen har fyllt i vad de kan eller har än. Då kan appen inte säga vad som saknas.</p>
        ) : (
          <div className="space-y-3">
            <Have title="Kunskaper som finns" items={summary.haveSkills} />
            <Missing title="Kunskaper som ingen har angett" items={summary.missingSkills} />
            <Have title="Saker som finns" items={summary.haveThings} />
            <Missing title="Saker som ingen har angett" items={summary.missingThings} />
            <p className="text-xs text-ink-soft">Att ingen har angett något betyder inte att det saknas i grannskapet. Fråga också grannar och andra grupper.</p>
          </div>
        )}

        <div>
          <p className="text-sm font-medium">Förslag på uppgiftsfördelning</p>
          {summary.schedule.length === 0 ? (
            <p className="text-sm text-ink-soft">Lägg till minst en vuxen som vill dela, så kan appen föreslå en fördelning.</p>
          ) : (
            <>
              <p className="mb-1 text-xs text-ink-soft">
                Fördelas jämnt, högst 3 uppgifter per person, och alla har en reserv som kan ta över, så att ingen blir utbränd. Uppgifterna är förslag. Ni bestämmer själva.
              </p>
              <ul className="space-y-2">
                {summary.schedule.map((r, i) => (
                  <li key={`${i}-${r.task}`}className="rounded-xl bg-paper p-2 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{r.task}</span>
                      <SourceLabelTag label={r.source} />
                    </div>
                    <p>
                      {r.assignee ? `Ansvarig: ${r.assignee}` : "Ingen ledig ännu. Fler behövs i gruppen."}
                      {r.reserve ? ` · Reserv: ${r.reserve}` : ""}
                      {r.assignee ? ` · ${r.when}` : ""}
                    </p>
                    <details className="mt-1">
                      <summary className="min-h-8 cursor-pointer font-medium">Varför?</summary>
                      <p className="mt-1">{r.why}</p>
                    </details>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => addToPlan(rulePatch, setPlanMsg)} className="btn-secondary mt-2">
                <ListPlus size={16} aria-hidden="true" /> Lägg till som ansvar i planen
              </button>
              {planMsg && (
                <p className="mt-1 flex items-center gap-1 text-sm text-forest-800" role="status">
                  <Check size={16} aria-hidden="true" /> {planMsg}
                </p>
              )}
            </>
          )}
        </div>

        <div>
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            Daglig koll vid fast tid <SourceLabelTag label={summary.dailyCheck.source} />
          </p>
          <p className="text-sm text-ink-soft">{summary.dailyCheck.text}</p>
          <p className="text-xs text-ink-soft">{RT_NOTE}</p>
        </div>

        <div>
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            Vem kanske saknas i gruppen? <SourceLabelTag label="Ready Together" />
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {summary.reminders.map((r) => (
              <li key={r.text}>{r.text}</li>
            ))}
          </ul>
          <p className="text-xs text-ink-soft">Ready Together, Människor och kunskaper. {RT_NOTE}</p>
        </div>
      </section>

      {ai.mode === "server" && (
        <div className="space-y-2">
          <button type="button" onClick={askServer} disabled={busy} className="btn-secondary">
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
            {busy ? `Frågar ${ai.serverName} …` : `Be ${ai.serverName} sammanställa`}
          </button>
          <p className="text-xs text-ink-soft">Bara personer som valt Delar gärna skickas med kunskaper och saker. Övriga skickas med namn, utan uppgifter.</p>
          {aiResult?.note && (
            <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900" role="status">
              {aiResult.note}
            </p>
          )}
          {aiResult?.result && (
            <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3">
              <AiTag label={`${ai.serverName}s sammanställning`} />
              {aiResult.result.gaps.length > 0 && (
                <div>
                  <p className="text-sm font-medium">Luckor</p>
                  <ul className="list-disc pl-5 text-sm">
                    {aiResult.result.gaps.map((g) => (
                      <li key={g}>{g}</li>
                    ))}
                  </ul>
                </div>
              )}
              {aiResult.result.schedule.length > 0 && (
                <div>
                  <p className="text-sm font-medium">Schema</p>
                  <ul className="list-disc pl-5 text-sm">
                    {aiResult.result.schedule.map((r, i) => (
                      <li key={`${i}-${r.task}`}>
                        {r.task}: {r.assignee || "ingen ansvarig"}
                        {r.when ? `, ${r.when}` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {aiResult.result.missingInGroup.length > 0 && (
                <div>
                  <p className="text-sm font-medium">Kan saknas i gruppen</p>
                  <ul className="list-disc pl-5 text-sm">
                    {aiResult.result.missingInGroup.map((g) => (
                      <li key={g}>{g}</li>
                    ))}
                  </ul>
                </div>
              )}
              {aiResult.sources.length > 0 && <p className="text-sm text-ink-soft">Baserat på: {aiResult.sources.map((s) => s.label).join(", ")}</p>}
              {aiPatch && (aiPatch.ansvar as unknown[]).length > 0 && !aiApplied && (
                <SuggestionCard
                  acceptLabel="Lägg till i planen"
                  rejectLabel="Nej tack"
                  onAccept={() => {
                    addToPlan(aiPatch, () => undefined);
                    setAiApplied(true);
                  }}
                  onReject={() => setAiResult(null)}
                >
                  <p className="font-medium">Vill ni lägga {ai.serverName}s schema under Vem gör vad i planen? Ni kan ändra det efteråt.</p>
                </SuggestionCard>
              )}
              {aiApplied && <p className="text-sm text-forest-800">Schemat är sparat i planen.</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
