import { lazy, Suspense, useState } from "react";
import { MapPin, Plus, Trash2 } from "lucide-react";
import type { MemberPlace, PlaceKind } from "../types";

const PlaceMapPicker = lazy(() => import("./PlaceMapPicker"));

const PLACE_OPTIONS: { value: PlaceKind; label: string }[] = [
  { value: "hem", label: "Hem" },
  { value: "jobb", label: "Jobb" },
  { value: "skola", label: "Skola" },
  { value: "annat", label: "Annat" },
];

const inputClass = "min-h-11 w-full rounded-lg border border-sand-300 bg-white px-3 text-base";

type Props = { places: MemberPlace[]; onChange: (places: MemberPlace[]) => void };

/** Rounded to about 10 metres. Enough for "nearest shelter" and no more precise than needed. */
const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

/**
 * A member's usual places (home, work, school). Each place can get a point on the map, which is used to find the
 * nearest shelter. The point is address-like: it is saved on this device only and never sent to the AI.
 */
export default function MemberPlacesEditor({ places, onChange }: Props) {
  const [pickingIndex, setPickingIndex] = useState<number | null>(null);
  const setPlace = (i: number, change: (p: MemberPlace) => MemberPlace) => onChange(places.map((p, k) => (k === i ? change(p) : p)));

  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-soft">Vanliga platser (hem, jobb, skola)</p>
      {places.length === 0 && <p className="text-sm text-ink-soft">Ingen plats vald.</p>}
      {places.map((p, i) => {
        const hasPoint = typeof p.lat === "number" && typeof p.lng === "number";
        return (
          <div key={i} className="space-y-2 rounded-lg border border-sand-200 bg-white p-2">
            <div className="grid grid-cols-3 gap-2">
              <select
                aria-label="Typ av plats"
                value={p.kind}
                onChange={(e) => setPlace(i, (x) => ({ ...x, kind: e.target.value as PlaceKind }))}
                className={inputClass}
              >
                {PLACE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <input
                aria-label="Område eller ort"
                value={p.description}
                onChange={(e) => setPlace(i, (x) => ({ ...x, description: e.target.value }))}
                placeholder="Område eller ort"
                className={`${inputClass} col-span-2`}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-secondary"
                aria-expanded={pickingIndex === i}
                onClick={() => setPickingIndex(pickingIndex === i ? null : i)}
              >
                <MapPin size={16} aria-hidden="true" /> {pickingIndex === i ? "Stäng kartan" : hasPoint ? "Ändra punkt på kartan" : "Välj på kartan"}
              </button>
              {hasPoint && (
                <button
                  type="button"
                  className="text-sm underline underline-offset-2"
                  onClick={() => setPlace(i, ({ lat: _lat, lng: _lng, ...rest }) => rest)}
                >
                  Ta bort punkten
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPickingIndex(null);
                  onChange(places.filter((_, k) => k !== i));
                }}
                className="ml-auto inline-flex min-h-11 items-center gap-1 text-sm font-medium text-red-800 underline-offset-2 hover:underline"
              >
                <Trash2 size={16} aria-hidden="true" /> Ta bort platsen
              </button>
            </div>
            {hasPoint && pickingIndex !== i && <p className="text-xs text-ink-soft">Platsen har en punkt på kartan.</p>}
            {pickingIndex === i && (
              <div>
                <p className="mb-1 text-sm text-ink-soft">
                  Tryck på kartan där platsen ligger. Punkten sparas bara på den här enheten och skickas aldrig till AI. Till AI kan bara avståndet till närmaste
                  skyddsrum skickas.
                </p>
                <Suspense fallback={<p className="text-sm text-ink-soft">Laddar kartan …</p>}>
                  <PlaceMapPicker
                    value={hasPoint ? { name: p.description, lat: p.lat, lng: p.lng } : null}
                    onPick={(lat, lng) => setPlace(i, (x) => ({ ...x, lat: round4(lat), lng: round4(lng) }))}
                  />
                </Suspense>
              </div>
            )}
          </div>
        );
      })}
      <button type="button" className="btn-secondary" onClick={() => onChange([...places, { kind: places.length === 0 ? "hem" : "jobb", description: "" }])}>
        <Plus size={16} aria-hidden="true" /> Lägg till plats
      </button>
    </div>
  );
}
