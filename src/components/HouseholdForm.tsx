import { Minus, Plus } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import type { HousingType } from "../types";

const HOUSING: { id: HousingType; label: string }[] = [
  { id: "lägenhet", label: "Lägenhet" },
  { id: "radhus", label: "Radhus" },
  { id: "villa", label: "Villa" },
];

function Stepper(props: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const { label, value, min, max, onChange } = props;
  return (
    <div className="flex items-center justify-between gap-3">
      <span id={`lbl-${label}`}>{label}</span>
      <div className="flex items-center gap-2" role="group" aria-labelledby={`lbl-${label}`}>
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
  const { state, updateHousehold } = useApp();
  const h = state.household;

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
                h.housingType === id ? "border-forest-600 bg-forest-600 text-white" : "border-sand-300 bg-white"
              }`}
            >
              <input
                type="radio"
                name="housing"
                value={id}
                checked={h.housingType === id}
                onChange={() =>
                  updateHousehold({ housingType: id, privateWell: id === "lägenhet" ? false : h.privateWell })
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
        onChange={(v) => updateHousehold({ prescriptionMedicine: v })}
      />
      {h.housingType !== "lägenhet" && (
        <Toggle label="Egen brunn" checked={h.privateWell} onChange={(v) => updateHousehold({ privateWell: v })} />
      )}
    </div>
  );
}
