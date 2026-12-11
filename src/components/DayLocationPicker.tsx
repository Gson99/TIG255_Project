import { Shield } from "lucide-react";
import { useId } from "react";
import { places } from "../data/places";
import { getMyNearestShelters } from "../logic/shelters";
import { useApp } from "../state/AppStateContext";

/** Choose a daytime place and see the nearest shelter to home and to that place. */
export default function DayLocationPicker() {
  const { state, setDayLocation } = useApp();
  const id = useId();
  const nearest = getMyNearestShelters(state.dayLocationId);

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={id} className="mb-1 block text-sm text-ink-soft">
          Var är du oftast på dagen?
        </label>
        <select
          id={id}
          value={state.dayLocationId ?? ""}
          onChange={(e) => setDayLocation(e.target.value || null)}
          className="min-h-11 w-full rounded-lg border border-sand-300 bg-white px-3 text-base"
        >
          <option value="">Välj plats …</option>
          {places.dayLocations.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} – {d.description}
            </option>
          ))}
        </select>
      </div>
      <ul className="space-y-1 text-sm">
        {nearest.map((n) => (
          <li key={n.from} className="flex items-start gap-2">
            <Shield size={16} className="mt-0.5 shrink-0 text-slate-shelter" aria-hidden="true" />
            <span>
              Närmast {n.from}: <strong>{n.shelter.name}</strong> (ca {n.meters} m fågelvägen)
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-soft">Platserna är fiktiva. Det finns ingen garanterad plats i ett skyddsrum.</p>
    </div>
  );
}
