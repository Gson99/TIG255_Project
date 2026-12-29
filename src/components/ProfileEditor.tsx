import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import {
  currentBase,
  declineConsent,
  giveConsent,
  householdBase,
  newId,
  revokeConsent,
  updateMembers,
} from "../logic/profile";
import type { AgeGroup, AppState, GroupMember, Profile } from "../types";
import ConsentCard from "./ConsentCard";
import { Stepper } from "./HouseholdForm";
import MemberPlacesEditor from "./MemberPlacesEditor";
import MemberSkillsEditor from "./MemberSkillsEditor";

const AGE_OPTIONS: { value: AgeGroup | ""; label: string }[] = [
  { value: "", label: "Vill inte svara" },
  { value: "barn", label: "Barn" },
  { value: "vuxen", label: "Vuxen" },
  { value: "äldre", label: "Äldre" },
];

const inputClass = "min-h-11 w-full rounded-lg border border-sand-300 bg-white px-3 text-base";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-ink-soft">{label}</span>
      {children}
    </label>
  );
}

/** Edit everything the interview collects. All fields are optional. */
export default function ProfileEditor() {
  const { state, update, updateHousehold } = useApp();
  const { profile, consent } = state;
  const [askConsent, setAskConsent] = useState(false);

  const setProfile = (patch: Partial<Profile>) => update((s: AppState) => ({ ...s, profile: { ...s.profile, ...patch } }));
  // The household size is counted from how it was when the editor opened, so a corrected mistake leaves no trace.
  const base = useRef(householdBase(state));
  const setMembers = (change: (members: GroupMember[]) => GroupMember[]) =>
    update((s: AppState) => {
      base.current = currentBase(base.current, s);
      return updateMembers(s, change(s.profile.members), base.current);
    });
  const setMember = (id: string, change: (m: GroupMember) => GroupMember) =>
    setMembers((members) => members.map((m) => (m.id === id ? change(m) : m)));
  const addMember = () => {
    const id = newId();
    setMembers((members) => [...members, { id, name: "", places: [] }]);
  };
  const { adults, children } = state.household;
  // A number set by hand is the new starting point.
  const setSize = (patch: { adults?: number; children?: number }) => {
    base.current = { adults, children, ...patch, members: profile.members };
    updateHousehold(patch);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-soft">
        Allt är frivilligt. Du kan ändra eller radera uppgifterna när du vill. Antal vuxna och barn följer med när du ändrar vilka som bor i
        hushållet och deras åldersgrupp. Stämmer inte antalet kan du ändra det under listan. Bostad, husdjur och medicin ändrar du på fliken
        Hushåll.
      </p>

      <section aria-labelledby="pe-members" className="space-y-3">
        <h3 id="pe-members" className="font-semibold">
          Gruppmedlemmar
        </h3>
        <p className="text-sm text-ink-soft">Lägg till dig själv också.</p>
        {profile.members.length === 0 && <p className="text-sm text-ink-soft">Ingen har lagts till än.</p>}
        {profile.members.map((m) => {
          return (
            <div key={m.id} className="space-y-2 rounded-xl border border-sand-200 bg-paper p-3">
              <Field label="Namn eller roll">
                <input value={m.name} onChange={(e) => setMember(m.id, (x) => ({ ...x, name: e.target.value }))} className={inputClass} />
              </Field>
              <label className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={!m.livesElsewhere}
                  onChange={(e) =>
                    setMember(m.id, (x) => {
                      const copy = { ...x };
                      if (e.target.checked) delete copy.livesElsewhere;
                      else copy.livesElsewhere = true;
                      return copy;
                    })
                  }
                  className="h-6 w-6 accent-forest-600"
                />
                <span>Bor i hushållet</span>
              </label>
              <Field label="Åldersgrupp">
                <select
                  value={m.ageGroup ?? ""}
                  onChange={(e) =>
                    setMember(m.id, (x) => {
                      const copy = { ...x };
                      if (e.target.value) copy.ageGroup = e.target.value as AgeGroup;
                      else delete copy.ageGroup;
                      return copy;
                    })
                  }
                  className={inputClass}
                >
                  {AGE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </Field>
              {!m.livesElsewhere && !m.ageGroup && (
                <p className="text-sm text-ink-soft">Välj åldersgrupp så räknas personen med i hushållet.</p>
              )}
              {consent.sensitive ? (
                <Field label="Särskilda behov (känslig uppgift)">
                  <input
                    value={m.specialNeeds ?? ""}
                    onChange={(e) =>
                      setMember(m.id, (x) => {
                        const copy = { ...x };
                        if (e.target.value) copy.specialNeeds = e.target.value;
                        else delete copy.specialNeeds;
                        return copy;
                      })
                    }
                    placeholder="Till exempel rörelsehinder"
                    className={inputClass}
                  />
                </Field>
              ) : null}
              <MemberPlacesEditor places={m.places} onChange={(places) => setMember(m.id, (x) => ({ ...x, places }))} />
              <details className="rounded-lg bg-sand-100 px-3 py-2">
                <summary className="min-h-8 cursor-pointer text-sm font-medium">Vem kan vad? Vem har vad? (frivilligt)</summary>
                <div className="mt-2">
                  <MemberSkillsEditor member={m} onChange={(next) => setMember(m.id, () => next)} />
                </div>
              </details>
              <button
                type="button"
                onClick={() => setMembers((members) => members.filter((x) => x.id !== m.id))}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-red-800 underline-offset-2 hover:underline"
              >
                <Trash2 size={16} aria-hidden="true" /> Ta bort {m.name || "personen"}
              </button>
            </div>
          );
        })}
        <p role="status" className="text-sm font-medium">
          Hushållet räknas som {adults} {adults === 1 ? "vuxen" : "vuxna"} och {children} barn.
        </p>
        <Stepper label="Vuxna" value={adults} min={1} max={10} onChange={(v) => setSize({ adults: v })} />
        <Stepper label="Barn" value={children} min={0} max={10} onChange={(v) => setSize({ children: v })} />
        <button
          type="button"
          onClick={addMember}
          className="btn-secondary"
        >
          <Plus size={18} aria-hidden="true" /> Lägg till person
        </button>
      </section>

      <section aria-labelledby="pe-home" className="space-y-3">
        <h3 id="pe-home" className="font-semibold">
          Bostad och resurser
        </h3>
        <Field label="Våningsplan">
          <input value={profile.floor} onChange={(e) => setProfile({ floor: e.target.value })} placeholder="Till exempel 3 av 5" className={inputClass} />
        </Field>
        <Field label="Källare">
          <select
            value={profile.basement === null ? "" : profile.basement ? "ja" : "nej"}
            onChange={(e) => setProfile({ basement: e.target.value === "" ? null : e.target.value === "ja" })}
            className={inputClass}
          >
            <option value="">Vill inte svara</option>
            <option value="ja">Ja</option>
            <option value="nej">Nej</option>
          </select>
        </Field>
        <Field label="Utrustning hemma (radio, ficklampa, stormkök …)">
          <textarea value={profile.resources} onChange={(e) => setProfile({ resources: e.target.value })} rows={2} className={`${inputClass} py-2`} />
        </Field>
        <Field label="Befintliga planer">
          <textarea
            value={profile.existingPlans}
            onChange={(e) => setProfile({ existingPlans: e.target.value })}
            rows={2}
            className={`${inputClass} py-2`}
          />
        </Field>
      </section>

      <section aria-labelledby="pe-sensitive" className="space-y-3">
        <h3 id="pe-sensitive" className="font-semibold">
          Känsliga uppgifter (hälsa och medicin)
        </h3>
        {consent.sensitive ? (
          <>
            <p className="text-sm">Du har gett samtycke. Uppgifterna sparas på den här enheten och kan skickas till AI när du ber om hjälp.</p>
            <Field label="Notering om receptbelagd medicin">
              <input
                value={profile.medicineNote}
                onChange={(e) => setProfile({ medicineNote: e.target.value })}
                placeholder="Till exempel: förråd för två veckor"
                className={inputClass}
              />
            </Field>
            <button
              type="button"
              onClick={() => {
                if (confirm("Ta tillbaka samtycket? Särskilda behov, medicinnotering och medicin raderas.")) update(revokeConsent);
              }}
              className="btn-secondary"
            >
              Ta tillbaka samtycket och radera
            </button>
          </>
        ) : askConsent ? (
          <ConsentCard
            onAccept={() => {
              update(giveConsent);
              setAskConsent(false);
            }}
            onDecline={() => {
              update(declineConsent);
              setAskConsent(false);
            }}
            declineLabel="Nej tack"
          />
        ) : (
          <>
            <p className="text-sm text-ink-soft">
              Utan samtycke sparar vi inga uppgifter om särskilda behov eller medicin, och de skickas aldrig till AI.
            </p>
            <button type="button" onClick={() => setAskConsent(true)} className="btn-secondary">
              Ge samtycke
            </button>
          </>
        )}
      </section>
    </div>
  );
}
