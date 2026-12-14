// Nearest shelter by straight-line distance (haversine). No routing.
import { places } from "../data/places";
import type { Place } from "../types";
import { haversineMeters } from "./shelterGeo";

// The haversine formula lives in shelterGeo.ts, which the backend also uses.
export const distanceMeters = haversineMeters;

export function getNearestShelter(lat: number, lng: number): Place {
  let best = places.shelters[0];
  let bestDist = Infinity;
  for (const s of places.shelters) {
    const d = distanceMeters(lat, lng, s.lat, s.lng);
    if (d < bestDist) {
      best = s;
      bestDist = d;
    }
  }
  return best;
}

export function getDayLocation(id: string | null): Place | null {
  return places.dayLocations.find((d) => d.id === id) ?? null;
}

export type NearestShelterInfo = { from: string; shelter: Place; meters: number };

/** Nearest shelter to home and (if chosen) to the daytime place. */
export function getMyNearestShelters(dayLocationId: string | null): NearestShelterInfo[] {
  const result: NearestShelterInfo[] = [];
  const spots: { label: string; place: Place }[] = [{ label: "ditt hem", place: places.home }];
  const day = getDayLocation(dayLocationId);
  if (day) spots.push({ label: day.name, place: day });

  for (const { label, place } of spots) {
    const shelter = getNearestShelter(place.lat, place.lng);
    result.push({
      from: label,
      shelter,
      meters: Math.round(distanceMeters(place.lat, place.lng, shelter.lat, shelter.lng)),
    });
  }
  return result;
}
