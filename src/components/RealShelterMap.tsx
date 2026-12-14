import { useEffect } from "react";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import { TriangleAlert } from "lucide-react";
import L from "leaflet";
import { MAP_CENTER, SHELTER_NEAR_RADIUS_METERS } from "../config";
import {
  DISTANCE_NOTE,
  missingText,
  nearestText,
  placesWithoutShelter,
  placeTitle,
  SHELTER_CONTENT_NOTE,
  SHELTER_REMINDER,
  SHELTER_USE_NOTE,
} from "../logic/groupShelters";
import { sourceText } from "../logic/shelterGeo";
import TipsBox from "./TipsBox";
import { useApp } from "../state/AppStateContext";
import { useGroupShelters } from "../state/useGroupShelters";

const SHELTER_COLOR = "#475f7a";
const NEAREST_COLOR = "#1f3d5c";
const PLACE_COLOR = "#2f5d3f";

function FitToPoints({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = points.map((p) => p.join(",")).join(";");
  useEffect(() => {
    if (points.length === 0) return;
    map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 16 });
    // Only when the set of points changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

/** Real OSM map with MCF's shelters around the group's usual places, and the nearest shelter for each place. */
export default function RealShelterMap() {
  const { state } = useApp();
  const { loading, set, infos, hasPlaces } = useGroupShelters(state, true);
  const missing = placesWithoutShelter(infos);
  const nearestIds = new Set(infos.flatMap((i) => (i.nearest ? [i.nearest.shelter.id] : [])));
  const fitPoints: [number, number][] = infos.flatMap((i) => [
    [i.place.lat, i.place.lng] as [number, number],
    ...(i.nearest ? [[i.nearest.shelter.lat, i.nearest.shelter.lng] as [number, number]] : []),
  ]);
  const isExample = set?.source === "exempel";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative h-[45%] min-h-[220px]">
        <MapContainer center={MAP_CENTER} zoom={14} className="h-full w-full" zoomControl preferCanvas>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitToPoints points={fitPoints} />
          {set?.shelters.map((s) => (
            <CircleMarker
              key={s.id}
              center={[s.lat, s.lng]}
              radius={nearestIds.has(s.id) ? 9 : 5}
              pathOptions={{
                color: nearestIds.has(s.id) ? NEAREST_COLOR : SHELTER_COLOR,
                weight: nearestIds.has(s.id) ? 3 : 1,
                fillColor: SHELTER_COLOR,
                fillOpacity: isExample ? 0.25 : 0.7,
                dashArray: isExample ? "3 3" : undefined,
              }}
            >
              <Popup>
                <strong className="block text-base">{isExample ? "Exempel på skyddsrum (inte riktigt)" : "Skyddsrum"}</strong>
                <p className="!my-1">{s.capacity === null ? "Antal platser okänt" : `${s.capacity} platser`}</p>
                {s.description && !isExample && <p className="!my-1">Fastighet: {s.description}</p>}
                <p className="!my-1">{SHELTER_REMINDER}</p>
                <p className="!my-1 text-xs">Källa: {set ? sourceText(set) : ""}</p>
              </Popup>
            </CircleMarker>
          ))}
          {infos.map((i) =>
            i.nearest ? (
              <Polyline
                key={`line-${i.place.memberId}-${i.place.lat}-${i.place.lng}`}
                positions={[
                  [i.place.lat, i.place.lng],
                  [i.nearest.shelter.lat, i.nearest.shelter.lng],
                ]}
                pathOptions={{ color: PLACE_COLOR, weight: 2, dashArray: "6 6" }}
              />
            ) : null,
          )}
          {infos.map((i) => (
            <CircleMarker
              key={`place-${i.place.memberId}-${i.place.lat}-${i.place.lng}`}
              center={[i.place.lat, i.place.lng]}
              radius={10}
              pathOptions={{ color: "#ffffff", weight: 3, fillColor: PLACE_COLOR, fillOpacity: 1 }}
            >
              <Tooltip direction="top">{placeTitle(i.place)}</Tooltip>
              <Popup>
                <strong className="block text-base">{placeTitle(i.place)}</strong>
                <p className="!my-1">{nearestText(i)}</p>
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>
        <p
          className={`pointer-events-none absolute bottom-6 left-2 z-[1000] rounded-md px-2 py-1 text-xs shadow-sm ${
            isExample ? "bg-amber-100 font-semibold text-amber-950" : "bg-paper/90 text-ink-soft"
          }`}
        >
          Källa: {set ? sourceText(set) : "MCF, öppna data om skyddsrum"}
        </p>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-paper p-4 pb-6">
        {!hasPlaces && (
          <div className="space-y-2 rounded-xl border border-sand-200 bg-white p-3 text-sm">
            <p className="font-medium">Inga platser på kartan än.</p>
            <p>
              Gå till Min beredskap, öppna Gruppmedlemmar och välj en vanlig plats (hem, jobb eller skola) på kartan för varje person. Då visas närmaste skyddsrum för
              var och en här. Punkterna sparas bara på den här enheten.
            </p>
          </div>
        )}
        {loading && (
          <p className="text-sm text-ink-soft" role="status">
            Hämtar skyddsrum från MCF …
          </p>
        )}
        {set && isExample && (
          <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900" role="status">
            {set.note}
          </p>
        )}
        {set && !isExample && set.note && (
          <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900" role="status">
            {set.note}
          </p>
        )}
        {infos.length > 0 && (
          <section aria-labelledby="rs-nearest">
            <h2 id="rs-nearest" className="mb-1 font-semibold">
              Närmaste skyddsrum
            </h2>
            <ul className="space-y-1 text-sm">
              {infos.map((i) => (
                <li key={`li-${i.place.memberId}-${i.place.lat}-${i.place.lng}`}>
                  <strong>{placeTitle(i.place)}</strong>
                  {i.place.description ? ` (${i.place.description})` : ""}: {nearestText(i)}
                  {i.nearest?.shelter.description && !isExample ? ` – fastighet ${i.nearest.shelter.description}` : ""}.
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-ink-soft">
              {DISTANCE_NOTE} Källa: {set ? sourceText(set) : ""}.
            </p>
          </section>
        )}
        {missing.length > 0 && (
          <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" role="status">
            <p className="flex items-center gap-2 font-semibold">
              <TriangleAlert size={16} aria-hidden="true" /> Inget skyddsrum nära (inom {SHELTER_NEAR_RADIUS_METERS} meter fågelvägen)
            </p>
            <ul className="list-disc pl-5">
              {missing.map((m) => (
                <li key={`m-${m.place.memberId}-${m.place.lat}-${m.place.lng}`}>{missingText(m)}</li>
              ))}
            </ul>
            <p>Prata i gruppen om vad ni gör där, till exempel vilket annat skyddande utrymme som finns nära.</p>
          </div>
        )}
        {/* Tips only for real MCF data, never for the example data. */}
        <TipsBox where="karta" shelterInfo={set && !isExample ? infos : null} compact />
        <section className="space-y-1 rounded-xl border border-sand-200 bg-white p-3 text-sm" aria-label="Om skyddsrum">
          <p className="font-medium">{SHELTER_REMINDER}</p>
          <p>{SHELTER_CONTENT_NOTE}</p>
          <p>{SHELTER_USE_NOTE}</p>
        </section>
      </div>
    </div>
  );
}
