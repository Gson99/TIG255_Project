import { useId, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { declineConsent, giveConsent, revokeConsent } from "../logic/profile";
import type { HousingType } from "../types";
import ConsentCard from "./ConsentCard";

const HOUSING: { id: HousingType; label: string }[] = [
  { id: "lägenhet", label: "Lägenhet" },
  { id: "radhus", label: "Radhus" },
  { id: "villa", label: "Villa" },
];

export function Stepper(props: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const { label, value, min, max, onChange } = props;
  const labelId = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <span id={labelId}>{label}</span>
      <div className="flex items-center gap-2" role="group" aria-labelledby={labelId}>
        <button
          type="button"
          aria-label={`Minska ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-sand-300 bg-white disabled:opacity-40"
        >
          <Minus size={18} aria-hidden="true" />
        </button>
        <span className="w-6 text-center text-lg font-semibold" aria-live="polite">
          {value}
        </span>
        <button
          type="button"
          aria-label={`Öka ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-sand-300 bg-white disabled:opacity-40"
        >
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function Toggle(props: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
      <span>{props.label}</span>
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
        className="h-6 w-6 accent-forest-600"
      />
    </label>
  );
}

/** "Vårt hushåll": the facts that targets and hints are calculated from. */
export default function HouseholdForm() {
  const { state, updateHousehold, update } = useApp();
  const h = state.household;
  const [askConsent, setAskConsent] = useState(false);

  return (
    <div className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
      <Stepper label="Vuxna" value={h.adults} min={1} max={10} onChange={(v) => updateHousehold({ adults: v })} />
      <Stepper label="Barn" value={h.children} min={0} max={10} onChange={(v) => updateHousehold({ children: v })} />

      <fieldset>
        <legend className="mb-2">Boende</legend>
        <div className="grid grid-cols-3 gap-2">
          {HOUSING.map(({ id, label }) => (
            <label
              key={id}
              className={`flex min-h-11 cursor-pointer items-center justify-center rounded-xl border text-sm font-medium has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-forest-400 ${
                h.housingKnown && h.housingType === id ? "border-forest-600 bg-forest-600 text-white" : "border-sand-300 bg-white"
              }`}
            >
              <input
                type="radio"
                name="housing"
                value={id}
                checked={h.housingKnown && h.housingType === id}
                onChange={() =>
                  updateHousehold({ housingType: id, housingKnown: true, privateWell: id === "lägenhet" ? false : h.privateWell })
                }
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <Toggle label="Husdjur" checked={h.pets} onChange={(v) => updateHousehold({ pets: v })} />
      <Toggle
        label="Receptbelagd medicin"
        checked={h.prescriptionMedicine}
        onChange={(v) => {
          // Medicine is health information: it needs consent before it is saved (spec 9).
          if (!v) updateHousehold({ prescriptionMedicine: false });
          else if (state.consent.sensitive) updateHousehold({ prescriptionMedicine: true });
          else setAskConsent(true);
        }}
      />
      {askConsent && (
        <ConsentCard
          onAccept={() => {
            update((s) => ({ ...giveConsent(s), household: { ...s.household, prescriptionMedicine: true } }));
            setAskConsent(false);
          }}
          onDecline={() => {
            update(declineConsent);
            setAskConsent(false);
          }}
          declineLabel="Nej tack"
        />
      )}
      {state.consent.sensitive && (
        <button
          type="button"
          onClick={() => {
            if (confirm("Ta tillbaka samtycket? Särskilda behov och medicin raderas.")) update(revokeConsent);
          }}
          className="text-sm font-medium text-forest-700 underline underline-offset-2"
        >
          Ta tillbaka samtycket för känsliga uppgifter
        </button>
      )}
      {h.housingType !== "lägenhet" && (
        <Toggle label="Egen brunn" checked={h.privateWell} onChange={(v) => updateHousehold({ privateWell: v })} />
      )}
    </div>
  );
}
