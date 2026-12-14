import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { giveConsent, newId, declineConsent, revokeConsent } from "../logic/profile";
import type { AgeGroup, AppState, GroupMember, Profile } from "../types";
import ConsentCard from "./ConsentCard";
import DayLocationPicker from "./DayLocationPicker";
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
  const { state, update } = useApp();
  const { profile, consent } = state;
  const [askConsent, setAskConsent] = useState(false);

  const setProfile = (patch: Partial<Profile>) => update((s: AppState) => ({ ...s, profile: { ...s.profile, ...patch } }));
  const setMember = (id: string, change: (m: GroupMember) => GroupMember) =>
    setProfile({ members: profile.members.map((m) => (m.id === id ? change(m) : m)) });

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-soft">
        Allt är frivilligt. Du kan ändra eller radera uppgifterna när du vill. Antal vuxna och barn, bostad, husdjur och medicin ändrar du under
        Vårt hushåll.
      </p>

      <section aria-labelledby="pe-members" className="space-y-3">
        <h3 id="pe-members" className="font-semibold">
          Gruppmedlemmar
        </h3>
        {profile.members.length === 0 && <p className="text-sm text-ink-soft">Ingen har lagts till än.</p>}
        {profile.members.map((m) => {
          return (
            <div key={m.id} className="space-y-2 rounded-xl border border-sand-200 bg-paper p-3">
              <Field label="Namn eller roll">
                <input value={m.name} onChange={(e) => setMember(m.id, (x) => ({ ...x, name: e.target.value }))} className={inputClass} />
              </Field>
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
                onClick={() => setProfile({ members: profile.members.filter((x) => x.id !== m.id) })}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-red-800 underline-offset-2 hover:underline"
              >
                <Trash2 size={16} aria-hidden="true" /> Ta bort {m.name || "personen"}
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => setProfile({ members: [...profile.members, { id: newId(), name: "", places: [] }] })}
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
        <div>
          <p className="mb-1 text-sm text-ink-soft">Din dagplats</p>
          <DayLocationPicker />
        </div>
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
