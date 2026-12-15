import { lazy, Suspense, useId, useState } from "react";
import { MapPin } from "lucide-react";
import { getPlaceOptions, hasCoords, placeFromCoords, placeFromOption } from "../logic/plan";
import { useApp } from "../state/AppStateContext";
import type { PlanPlace } from "../types";

type Props = {
  label: string;
  value: PlanPlace | null;
  onChange: (place: PlanPlace | null) => void;
};

const PlaceMapPicker = lazy(() => import("./PlaceMapPicker"));

const CUSTOM = "__custom";

/** Pick one of the group's own places, tap on a small map, or write a name. Shown as a marker on the main map. */
export default function PlanPlaceField({ label, value, onChange }: Props) {
  const selectId = useId();
  const nameId = useId();
  const [mapOpen, setMapOpen] = useState(false);
  const { state } = useApp();
  const options = getPlaceOptions(state);
  const selected = value ? (value.placeId && options.some((o) => o.id === value.placeId) ? value.placeId : CUSTOM) : "";

  return (
    <div className="space-y-2">
      <label htmlFor={selectId} className="block text-sm font-medium">
        {label}
      </label>
      <select
        id={selectId}
        value={selected}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "") onChange(null);
          else if (v === CUSTOM) onChange({ name: value?.name ?? "" });
          else {
            const o = options.find((x) => x.id === v);
            if (o) onChange(placeFromOption(o));
          }
        }}
        className="min-h-11 w-full rounded-lg border border-sand-300 bg-white px-2"
      >
        <option value="">Inte vald</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
        <option value={CUSTOM}>Annan plats (skriv namn eller välj på kartan)</option>
      </select>

      {selected === CUSTOM && (
        <div>
          <label htmlFor={nameId} className="sr-only">
            Namn på platsen
          </label>
          <input
            id={nameId}
            value={value?.name ?? ""}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            placeholder="Namn på platsen"
            className="min-h-11 w-full rounded-lg border border-sand-300 bg-white px-3"
          />
        </div>
      )}

      <button type="button" onClick={() => setMapOpen((o) => !o)} className="btn-secondary" aria-expanded={mapOpen}>
        <MapPin size={16} aria-hidden="true" /> {mapOpen ? "Stäng kartan" : "Välj på kartan"}
      </button>
      {hasCoords(value) && !mapOpen && <p className="text-xs text-ink-soft">Platsen visas på kartan.</p>}
      {value && !hasCoords(value) && <p className="text-xs text-ink-soft">Platsen har ingen punkt på kartan än. Välj på kartan om du vill se den där.</p>}

      {mapOpen && (
        <div>
          <p className="mb-1 text-sm text-ink-soft">Tryck på kartan där platsen ligger.</p>
          <Suspense fallback={<p className="text-sm text-ink-soft">Laddar kartan …</p>}>
            <PlaceMapPicker
              value={value}
              onPick={(lat, lng) => onChange(placeFromCoords(lat, lng, value && !value.placeId && value.name ? value.name : undefined))}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
}
