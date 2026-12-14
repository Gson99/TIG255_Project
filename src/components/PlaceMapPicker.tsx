import { CircleMarker, MapContainer, TileLayer, useMapEvents } from "react-leaflet";
import { MAP_CENTER, MAP_ZOOM } from "../config";
import { hasCoords } from "../logic/plan";
import type { PlanPlace } from "../types";

function ClickToPick({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

type Props = { value: PlanPlace | null; onPick: (lat: number, lng: number) => void };

/** A small map where a tap chooses a place. Loaded only when opened (Leaflet needs a browser). */
export default function PlaceMapPicker({ value, onPick }: Props) {
  return (
    <MapContainer center={hasCoords(value) ? [value.lat, value.lng] : MAP_CENTER} zoom={MAP_ZOOM} className="h-60 w-full rounded-xl" zoomControl>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <ClickToPick onPick={onPick} />
      {hasCoords(value) && <CircleMarker center={[value.lat, value.lng]} radius={10} pathOptions={{ color: "#2f5d3f", fillOpacity: 0.5 }} />}
    </MapContainer>
  );
}
