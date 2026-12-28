// Places the user wrote as text ("skola i Angered") become points on the map (persona test 2026-12-22, Ahmed and Fatima).
// The server looks the name up in OpenStreetMap (Nominatim). Only the place text is sent, never the person's name.
// The user confirms every point before it is saved. Pure code, so it can be tested.
import type { AppState, PlaceKind } from "../types";

export type PlaceHit = {
  /** Short name, e.g. "Angered, Göteborg". */
  label: string;
  lat: number;
  lng: number;
};

export type UnlocatedPlace = {
  memberId: string;
  memberName: string;
  placeIndex: number;
  kind: PlaceKind;
  description: string;
};

export const LOOKUP_NOTE = "Platsnamnet skickas till OpenStreetMap för att hitta det på kartan. Namn på personer skickas inte.";

/**
 * The words that name the place: "skola i Angered" → "Angered", "jobbar på Lindholmen" → "Lindholmen".
 * A name such as "Hvitfeldtska gymnasiet" is kept as it is.
 */
export function cleanPlaceQuery(text: string): string {
  return text
    .trim()
    .replace(/^(min |mitt |vår |barnens )?(skola|skolan|förskola|förskolan|jobb|jobbet|arbete|arbetet|jobbar|arbetar|hem|hemma|bor|plugg|pluggar)\s+(i|på|vid)\s+/i, "")
    .replace(/^(i|på|vid)\s+/i, "")
    .replace(/[.!?]+$/, "")
    .trim()
    .slice(0, 100);
}

/** Too short or not a place ("Buss", "vet ej"): no lookup. */
export function isLookupWorthy(query: string): boolean {
  return query.length >= 3 && !/^(vet ej|vet inte|okänt|buss|bil|hemma|överallt|olika)$/i.test(query);
}

/** Nominatim's answer → at most three hits with short names. Anything without coordinates is skipped. */
export function parseNominatim(raw: unknown): PlaceHit[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r) => {
    if (typeof r !== "object" || r === null) return [];
    const o = r as Record<string, unknown>;
    const lat = Number(o.lat);
    const lng = Number(o.lon);
    const display = typeof o.display_name === "string" ? o.display_name : "";
    const name = (typeof o.name === "string" && o.name.trim()) || display.split(",")[0].trim();
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !name) return [];
    // "Angered" + the town from addressdetails → "Angered, Göteborg".
    const a = typeof o.address === "object" && o.address !== null ? (o.address as Record<string, unknown>) : {};
    const town = [a.city, a.town, a.village, a.municipality].find((v): v is string => typeof v === "string" && v.trim() !== "");
    return [{ label: town && town !== name ? `${name}, ${town}` : name, lat, lng }];
  }).slice(0, 3);
}

/** The members' usual places that have a description but no point on the map. */
export function unlocatedPlaces(state: AppState): UnlocatedPlace[] {
  return state.profile.members.flatMap((m) =>
    m.places.flatMap((p, placeIndex) =>
      p.description.trim() && (typeof p.lat !== "number" || typeof p.lng !== "number")
        ? [{ memberId: m.id, memberName: m.name.trim() || "Namnlös", placeIndex, kind: p.kind, description: p.description.trim() }]
        : [],
    ),
  );
}

/** Saves the point the user confirmed. */
export function setPlacePoint(state: AppState, memberId: string, placeIndex: number, lat: number, lng: number): AppState {
  return {
    ...state,
    profile: {
      ...state.profile,
      members: state.profile.members.map((m) =>
        m.id === memberId ? { ...m, places: m.places.map((p, i) => (i === placeIndex ? { ...p, lat, lng } : p)) } : m,
      ),
    },
  };
}
