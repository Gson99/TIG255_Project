import { useState } from "react";
import { MapContainer, Marker, Polygon, Popup, TileLayer, Tooltip } from "react-leaflet";
import { Lock } from "lucide-react";
import { MAP_CENTER, MAP_ZOOM } from "../config";
import { places } from "../data/places";
import { getMapFeatures } from "../logic/mapFeatures";
import { getAreaSummary } from "../logic/community";
import { iconFor } from "../components/map/icons";
import LayerChips, { type LayerOption } from "../components/map/LayerChips";
import RealShelterMap from "../components/RealShelterMap";
import { useApp } from "../state/AppStateContext";
import type { LayerId } from "../types";

const LAYER_OPTIONS: LayerOption[] = [
  { id: "shelters", label: "Skyddsrum" },
  { id: "myPlaces", label: "Mina platser" },
  { id: "gathering", label: "Samlingsplatser" },
  { id: "storage", label: "Gemensamma förråd" },
  { id: "resources", label: "Delade resurser" },
  { id: "competencies", label: "Kompetenser" },
  { id: "activities", label: "Aktiviteter" },
];

type MapMode = "demo" | "real";

const MODES: { id: MapMode; label: string }[] = [
  { id: "demo", label: "Demoläge" },
  { id: "real", label: "Riktiga skyddsrum (MCF)" },
];

export default function MapPage() {
  const { state } = useApp();
  const [mode, setMode] = useState<MapMode>("demo");
  const [visible, setVisible] = useState<Set<LayerId>>(
    () => new Set(LAYER_OPTIONS.map((o) => o.id)),
  );
  const features = getMapFeatures(state);
  const area = getAreaSummary(state);
  const areaText = `${area.preparations} förberedelser genomförda · ${area.competenciesShared} kompetenser delade`;

  function toggle(id: LayerId) {
    setVisible((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const modeSwitch = (
    <div className="no-scrollbar flex gap-2 overflow-x-auto px-3 pt-2" role="group" aria-label="Kartläge">
      {MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          aria-pressed={mode === m.id}
          onClick={() => setMode(m.id)}
          className={`min-h-11 shrink-0 rounded-lg border px-4 text-sm font-semibold shadow-sm ${
            mode === m.id ? "border-slate-shelter bg-slate-shelter text-white" : "border-sand-300 bg-paper text-ink"
          }`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );

  if (mode === "real") {
    return (
      <div className="absolute inset-0 flex flex-col">
        <div className="z-[1000] bg-paper/95 pb-2 shadow-sm">{modeSwitch}</div>
        <RealShelterMap />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="z-[1000] bg-paper/95 shadow-sm">
        {modeSwitch}
        <LayerChips options={LAYER_OPTIONS} visible={visible} onToggle={toggle} />
        <p className="px-4 pb-2 text-sm text-ink-soft" aria-live="polite">
          <span className="font-medium text-forest-800">{places.area.name}:</span> {areaText}
        </p>
      </div>

      <div className="relative min-h-0 flex-1">
        <MapContainer center={MAP_CENTER} zoom={MAP_ZOOM} className="h-full w-full" zoomControl>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <Polygon
            positions={places.area.polygon}
            // One muted green; a slightly stronger tone the more the area has prepared.
            pathOptions={{ color: "#4f7d5f", weight: 2, fillColor: "#4f7d5f", fillOpacity: 0.06 + area.level * 0.24 }}
          >
            <Tooltip sticky>
              <strong>{places.area.name}</strong>
              <br />
              {areaText}
            </Tooltip>
          </Polygon>

          {features
            .filter((f) => visible.has(f.layer))
            .map((f) => (
              <Marker
                key={f.id}
                position={[f.lat, f.lng]}
                icon={iconFor(f)}
                title={f.title}
                zIndexOffset={f.highlighted || f.kind === "home" ? 500 : 0}
              >
                <Popup>
                  <strong className="block text-base">{f.title}</strong>
                  {f.isPrivate && (
                    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-forest-50 px-2 py-0.5 text-xs text-forest-700">
                      <Lock size={12} aria-hidden="true" /> Bara du ser detta
                    </span>
                  )}
                  {f.note && <p className="!my-1 font-semibold text-forest-700">{f.note}</p>}
                  {f.popup && <p className="!my-1">{f.popup}</p>}
                  {f.lines && (
                    <ul className="!my-1 list-disc pl-4">
                      {f.lines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                </Popup>
              </Marker>
            ))}
        </MapContainer>

        <p className="pointer-events-none absolute bottom-6 left-2 z-[1000] rounded-md bg-paper/90 px-2 py-1 text-xs text-ink-soft shadow-sm">
          Demoläge – alla platser är fiktiva
        </p>
      </div>
    </div>
  );
}
