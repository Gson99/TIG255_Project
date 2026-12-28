import { useEffect, useRef, useState } from "react";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { LocateFixed, RefreshCw, TriangleAlert } from "lucide-react";
import L from "leaflet";
import { MAP_CENTER, MAP_ZOOM, SHELTER_BBOX_MARGIN_METERS, SHELTER_NEAR_RADIUS_METERS } from "../config";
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
import { loadAreaShelters } from "../logic/shelterClient";
import { bboxAround, haversineMeters, MAX_BBOX_DEGREES, roundMeters, sourceText, type Bbox, type Shelter, type ShelterResponse } from "../logic/shelterGeo";
import TipsBox from "./TipsBox";
import { useApp } from "../state/AppStateContext";
import { useGroupShelters } from "../state/useGroupShelters";
import { isSolo } from "../logic/solo";
import { unlocatedPlaces } from "../logic/placeLookup";
import PlacesToLocate from "./PlacesToLocate";

const SHELTER_COLOR = "#475f7a";
const NEAREST_COLOR = "#1f3d5c";
const PLACE_COLOR = "#2f5d3f";
const MEETING_COLOR = "#8a5a12";
/** Wait this long after the map stops moving before fetching shelters for the new area. */
const MOVE_DEBOUNCE_MS = 400;

type AreaState =
  | { status: "idle" }
  | { status: "too-large" }
  | { status: "loading" }
  | { status: "ok"; set: ShelterResponse }
  | { status: "error"; message: string };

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

/** Fetches MCF's shelters for the visible part of the map each time the map stops moving. */
function AreaLoader({ onChange, reloadToken }: { onChange: (s: AreaState) => void; reloadToken: number }) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const request = useRef(0);
  const map = useMapEvents({
    moveend: () => schedule(),
  });

  function schedule() {
    clearTimeout(timer.current);
    timer.current = setTimeout(load, MOVE_DEBOUNCE_MS);
  }

  function load() {
    const b = map.getBounds();
    const bbox: Bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    if (bbox[2] - bbox[0] > MAX_BBOX_DEGREES - 0.02 || bbox[3] - bbox[1] > MAX_BBOX_DEGREES - 0.02) {
      onChange({ status: "too-large" });
      return;
    }
    const id = ++request.current;
    onChange({ status: "loading" });
    loadAreaShelters(bbox)
      .then((set) => {
        if (id === request.current) onChange({ status: "ok", set });
      })
      .catch((e: unknown) => {
        if (id === request.current) onChange({ status: "error", message: e instanceof Error ? e.message : "Skyddsrummen kunde inte hämtas." });
      });
  }

  useEffect(() => {
    load();
    return () => clearTimeout(timer.current);
    // Load once on start and again when the user presses "Försök igen".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadToken]);
  return null;
}

/** Button that moves the map to where the device is. The position is not saved or sent anywhere except to the map tiles. */
function LocateButton({ onError, onLocated }: { onError: (message: string | null) => void; onLocated: (lat: number, lng: number) => void }) {
  const map = useMap();
  const [busy, setBusy] = useState(false);
  if (!("geolocation" in navigator)) return null;
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        onError(null);
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setBusy(false);
            onLocated(pos.coords.latitude, pos.coords.longitude);
            map.flyTo([pos.coords.latitude, pos.coords.longitude], 16);
          },
          () => {
            setBusy(false);
            onError("Din position kunde inte hämtas. Flytta kartan själv i stället.");
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
        );
      }}
      className="absolute right-2 top-2 z-[1000] flex min-h-11 items-center gap-1 rounded-lg border border-sand-300 bg-paper px-3 text-sm font-semibold shadow-sm disabled:opacity-60"
    >
      <LocateFixed size={16} aria-hidden="true" /> {busy ? "Söker …" : "Visa min position"}
    </button>
  );
}

/**
 * Real OSM map with MCF's shelters. Shelters are fetched for the visible area, and around the group's usual places
 * (with the nearest shelter for each place). Only real data from MCF is shown.
 */
export default function RealShelterMap() {
  const { state } = useApp();
  const group = useGroupShelters(state, true);
  const { set, infos, hasPlaces } = group;
  const [area, setArea] = useState<AreaState>({ status: "idle" });
  const [reloadToken, setReloadToken] = useState(0);
  const [locateError, setLocateError] = useState<string | null>(null);
  /** The device's position after "Visa min position". Only kept in memory, never saved or sent to the AI. */
  const [myPos, setMyPos] = useState<{ lat: number; lng: number } | null>(null);
  /** Shelters in a box around the position, so the nearest one is found even if it is outside the visible map. */
  const [aroundMe, setAroundMe] = useState<Shelter[]>([]);

  function located(lat: number, lng: number) {
    setMyPos({ lat, lng });
    setAroundMe([]);
    loadAreaShelters(bboxAround(lat, lng, SHELTER_BBOX_MARGIN_METERS))
      .then((r) => setAroundMe(r.shelters))
      .catch((e: unknown) => setLocateError(e instanceof Error ? e.message : "Skyddsrummen kunde inte hämtas."));
  }

  const missing = placesWithoutShelter(infos);
  const nearestIds = new Set(infos.flatMap((i) => (i.nearest ? [i.nearest.shelter.id] : [])));
  const fitPoints: [number, number][] = infos.flatMap((i) => [
    [i.place.lat, i.place.lng] as [number, number],
    ...(i.nearest ? [[i.nearest.shelter.lat, i.nearest.shelter.lng] as [number, number]] : []),
  ]);

  // Shelters in view plus those around the group's places, each shown once.
  const byId = new Map<string, Shelter>();
  if (area.status === "ok") for (const s of area.set.shelters) byId.set(s.id, s);
  if (set) for (const s of set.shelters) byId.set(s.id, s);
  for (const s of aroundMe) byId.set(s.id, s);
  const shelters = [...byId.values()];
  const shown: ShelterResponse | null = area.status === "ok" ? area.set : set;
  const nearMe = myPos
    ? shelters
        .map((s) => ({ s, meters: haversineMeters(myPos.lat, myPos.lng, s.lat, s.lng) }))
        .sort((a, b) => a.meters - b.meters)
        .slice(0, 3)
    : [];

  const meetingPlaces = [
    { label: "Mötesplats", place: state.plan.meetingPlace },
    { label: "Reservmötesplats", place: state.plan.backupPlace },
  ].flatMap((m) => (m.place && typeof m.place.lat === "number" && typeof m.place.lng === "number" ? [{ ...m, lat: m.place.lat, lng: m.place.lng }] : []));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative h-[55%] min-h-[260px]">
        <MapContainer center={MAP_CENTER} zoom={MAP_ZOOM} className="h-full w-full" zoomControl preferCanvas>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitToPoints points={fitPoints} />
          <AreaLoader onChange={setArea} reloadToken={reloadToken} />
          <LocateButton onError={setLocateError} onLocated={located} />
          {myPos && (
            <CircleMarker center={[myPos.lat, myPos.lng]} radius={9} pathOptions={{ color: "#ffffff", weight: 3, fillColor: "#1d4ed8", fillOpacity: 1 }}>
              <Tooltip direction="top">Du är här</Tooltip>
            </CircleMarker>
          )}
          {shelters.map((s) => (
            <CircleMarker
              key={s.id}
              center={[s.lat, s.lng]}
              radius={nearestIds.has(s.id) ? 9 : 6}
              pathOptions={{
                color: nearestIds.has(s.id) ? NEAREST_COLOR : SHELTER_COLOR,
                weight: nearestIds.has(s.id) ? 3 : 1,
                fillColor: SHELTER_COLOR,
                fillOpacity: 0.7,
              }}
            >
              <Popup>
                <strong className="block text-base">Skyddsrum</strong>
                <p className="!my-1">
                  {s.capacity === null ? "Antal skyddsplatser okänt" : `Byggt för ${s.capacity} personer (antal skyddsplatser enligt MCF)`}
                </p>
                {myPos && <p className="!my-1">Ungefär {roundMeters(haversineMeters(myPos.lat, myPos.lng, s.lat, s.lng))} meter fågelvägen från dig</p>}
                {s.description && <p className="!my-1">Fastighet: {s.description}</p>}
                <p className="!my-1">{SHELTER_REMINDER}</p>
                <p className="!my-1 text-xs">Källa: {sourceText({ fetchedAt: shown?.fetchedAt ?? new Date().toISOString(), shelters: [s] })}</p>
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
          {meetingPlaces.map((m) => (
            <CircleMarker
              key={`meet-${m.label}`}
              center={[m.lat, m.lng]}
              radius={10}
              pathOptions={{ color: "#ffffff", weight: 3, fillColor: MEETING_COLOR, fillOpacity: 1 }}
            >
              <Tooltip direction="top">
                {m.label}: {m.place?.name}
              </Tooltip>
            </CircleMarker>
          ))}
        </MapContainer>
        <p className="pointer-events-none absolute bottom-6 left-2 z-[1000] rounded-md bg-paper/90 px-2 py-1 text-xs text-ink-soft shadow-sm">
          Källa: {shown ? sourceText(shown) : "MCF, öppna data om skyddsrum"}
        </p>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-paper p-4 pb-6">
        <div aria-live="polite" className="space-y-2">
          {area.status === "loading" && <p className="text-sm text-ink-soft">Hämtar skyddsrum från MCF …</p>}
          {area.status === "ok" && (
            <p className="text-sm text-ink-soft">
              {area.set.shelters.length === 0
                ? "Inga skyddsrum i den här delen av kartan. Flytta eller zooma ut kartan."
                : `${area.set.shelters.length} skyddsrum i den här delen av kartan.`}
            </p>
          )}
          {area.status === "too-large" && <p className="text-sm text-ink-soft">Zooma in för att se skyddsrummen. Området är för stort för att hämta på en gång.</p>}
          {locateError && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{locateError}</p>}
          {(area.status === "error" || group.error) && (
            <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950" role="alert">
              <p>{area.status === "error" ? area.message : group.error}</p>
              <button
                type="button"
                className="btn-secondary inline-flex items-center gap-1"
                onClick={() => {
                  setReloadToken((t) => t + 1);
                  if (group.error) group.retry();
                }}
              >
                <RefreshCw size={16} aria-hidden="true" /> Försök igen
              </button>
            </div>
          )}
          {shown?.note && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{shown.note}</p>}
        </div>

        {myPos && (
          <section aria-labelledby="rs-near-me">
            <h2 id="rs-near-me" className="mb-1 font-semibold">
              Närmast dig just nu
            </h2>
            {nearMe.length === 0 ? (
              <p className="text-sm text-ink-soft">Inga skyddsrum hämtade runt dig än. Vänta en stund eller zooma ut.</p>
            ) : (
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {nearMe.map(({ s, meters }) => (
                  <li key={s.id}>
                    Ungefär {roundMeters(meters)} meter fågelvägen
                    {s.capacity === null ? "" : `, byggt för ${s.capacity} personer`}
                    {s.description ? ` – fastighet ${s.description}` : ""}
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-1 text-xs text-ink-soft">
              {DISTANCE_NOTE} Din position sparas inte och skickas inte till AI:n.
            </p>
          </section>
        )}

        <PlacesToLocate />

        {!hasPlaces && unlocatedPlaces(state).length === 0 && (
          <div className="space-y-2 rounded-xl border border-sand-200 bg-white p-3 text-sm">
            <p className="font-medium">{isSolo(state) ? "Se närmaste skyddsrum för dig" : "Se närmaste skyddsrum för er grupp"}</p>
            <p>
              Gå till Min beredskap → Översikt → Redigera profil och gruppmedlemmar, och välj en vanlig plats (hem, jobb eller skola) på kartan för varje person. Då visas närmaste skyddsrum för
              var och en här. Punkterna sparas bara på den här enheten.
            </p>
          </div>
        )}
        {group.loading && (
          <p className="text-sm text-ink-soft" role="status">
            Hämtar skyddsrum runt gruppens platser …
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
                  {i.nearest?.shelter.description ? ` – fastighet ${i.nearest.shelter.description}` : ""}.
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
        <TipsBox where="karta" compact />
        <section className="space-y-1 rounded-xl border border-sand-200 bg-white p-3 text-sm" aria-label="Om skyddsrum">
          <p className="font-medium">{SHELTER_REMINDER}</p>
          <p>{SHELTER_CONTENT_NOTE}</p>
          <p>{SHELTER_USE_NOTE}</p>
        </section>
      </div>
    </div>
  );
}
