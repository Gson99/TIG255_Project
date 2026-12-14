// Nearest shelter per group member and usual place (spec 4.5 and 8.2). Pure code, so it can be tested.
// Distances are straight-line ("ungefär X meter fågelvägen"), never walking distances.
import { SHELTER_BBOX_MARGIN_METERS, SHELTER_NEAR_RADIUS_METERS } from "../config";
import type { AppState, PlaceKind } from "../types";
import { nearestShelter, roundMeters, sourceText, type NearestResult, type Shelter, type ShelterResponse } from "./shelterGeo";

export const SHELTER_REMINDER = "Du tillhör inget särskilt skyddsrum. Du går till det som är närmast där du är. (MCF)";
export const SHELTER_USE_NOTE =
  "Skyddsrum kan i fredstid användas till annat och ska kunna göras i ordning inom två dygn (MCF). Appen vet inte om ett skyddsrum är öppet, i ordning eller tillgängligt.";
export const SHELTER_CONTENT_NOTE =
  "I ett skyddsrum finns vatten, värme, ventilation och toalett, men ingen mat och inga hygienartiklar (MCF).";
/** MCF's list (a selection) of what to bring, as it stands in the knowledge base (Skyddsrum). */
export const SHELTER_BRING_LIST =
  "ficklampa, vatten, mat som inte behöver lagas, mediciner, glasögon/hörapparat, varma kläder, id-kort, nycklar, mobil och powerbank, radio, liggunderlag, hörselkåpor";
export const DISTANCE_NOTE = "Avstånden är fågelvägen, inte gångavstånd.";

const KIND_LABEL: Record<PlaceKind, string> = { hem: "hem", jobb: "jobb", skola: "skola", annat: "annan plats" };

export type GroupPlaceRef = {
  memberId: string;
  memberName: string;
  kind: PlaceKind;
  /** "hem", "jobb", "skola" or "annan plats". */
  kindLabel: string;
  /** What the user wrote, e.g. "Hisingen". */
  description: string;
  lat: number;
  lng: number;
};

/** The members' usual places that have a point on the map. */
export function groupPlaces(state: AppState): GroupPlaceRef[] {
  return state.profile.members.flatMap((m) =>
    m.places.flatMap((p) =>
      typeof p.lat === "number" && typeof p.lng === "number"
        ? [{ memberId: m.id, memberName: m.name.trim() || "Namnlös", kind: p.kind, kindLabel: KIND_LABEL[p.kind], description: p.description, lat: p.lat, lng: p.lng }]
        : [],
    ),
  );
}

/** Stable text for a list of places (used to know whether the fetched shelters still fit). */
export function placesKey(refs: Pick<GroupPlaceRef, "lat" | "lng">[]): string {
  return refs.map((r) => `${r.lat.toFixed(3)},${r.lng.toFixed(3)}`).sort().join(";");
}

export type PlaceShelterInfo = {
  place: GroupPlaceRef;
  nearest: NearestResult | null;
  /** True if there is no shelter within the radius (or none at all in the fetched area). */
  missing: boolean;
};

export function analyzeGroupShelters(places: GroupPlaceRef[], shelters: Shelter[], radiusMeters: number = SHELTER_NEAR_RADIUS_METERS): PlaceShelterInfo[] {
  return places.map((place) => {
    const nearest = nearestShelter(place.lat, place.lng, shelters);
    return { place, nearest, missing: nearest === null || nearest.meters > radiusMeters };
  });
}

/** The places that have no shelter nearby. Also the basis for the proactive tip on the map. */
export function placesWithoutShelter(infos: PlaceShelterInfo[]): PlaceShelterInfo[] {
  return infos.filter((i) => i.missing);
}

/** "Anna, hem". */
export function placeTitle(p: GroupPlaceRef): string {
  return `${p.memberName}, ${p.kindLabel}`;
}

/** "ungefär 340 meter fågelvägen, 33 platser". */
export function nearestText(info: PlaceShelterInfo): string {
  if (info.nearest === null) return "Inget skyddsrum hittades i området som hämtades";
  const { shelter, meters } = info.nearest;
  // Shelters are only fetched this far out, so a farther one is not necessarily the nearest.
  if (meters > SHELTER_BBOX_MARGIN_METERS) return `närmaste skyddsrum är längre bort än ${SHELTER_BBOX_MARGIN_METERS} meter fågelvägen`;
  const places = shelter.capacity === null ? "antal platser okänt" : `${shelter.capacity} platser`;
  return `ungefär ${roundMeters(meters)} meter fågelvägen, ${places}`;
}

export function missingText(info: PlaceShelterInfo, radiusMeters: number = SHELTER_NEAR_RADIUS_METERS): string {
  return info.nearest === null
    ? `Inget skyddsrum hittades nära ${placeTitle(info.place)}.`
    : `Närmaste skyddsrum är längre bort än ${radiusMeters} meter fågelvägen från ${placeTitle(info.place)}.`;
}

// ---------- What is sent to the AI (hamta_karta) ----------

/**
 * Only results go to the AI: distance (rounded), number of places and the source. NOT the coordinates of the
 * places (they are address-like) and not the shelters' positions or property designations, which would reveal
 * about where the person is. The members' names and place descriptions are already part of the profile.
 */
export function shelterAiContext(infos: PlaceShelterInfo[], set: Pick<ShelterResponse, "source" | "fetchedAt" | "shelters">, radiusMeters: number = SHELTER_NEAR_RADIUS_METERS) {
  return {
    kalla: sourceText(set),
    ...(set.source === "exempel" ? { varning: "Exempeldata. Det är inte riktiga skyddsrum." } : {}),
    avstand_ar: "fågelvägen, inte gångavstånd",
    paminnelse: SHELTER_REMINDER,
    obs: SHELTER_USE_NOTE,
    platser: infos.map((i) => ({
      medlem: i.place.memberName,
      plats: i.place.kindLabel,
      beskrivning: i.place.description,
      narmaste_skyddsrum:
        i.nearest === null
          ? null
          : i.nearest.meters > SHELTER_BBOX_MARGIN_METERS
            ? { langre_bort_an_meter_fagelvagen: SHELTER_BBOX_MARGIN_METERS }
            : { meter_fagelvagen: roundMeters(i.nearest.meters), antal_platser: i.nearest.shelter.capacity },
      inget_skyddsrum_inom_meter: i.missing ? radiusMeters : null,
    })),
  };
}

// ---------- Simulated answer ----------

/** Rule-based answer for questions about shelters. `infos` is empty if no place has a point on the map. */
export function simulatedShelterAnswer(infos: PlaceShelterInfo[], set: ShelterResponse | null, radiusMeters: number = SHELTER_NEAR_RADIUS_METERS): string {
  const parts: string[] = [];
  if (infos.length === 0 || set === null) {
    parts.push(
      "Jag vet inte var era vanliga platser ligger än. Lägg till en plats på kartan för varje gruppmedlem (Min beredskap, Gruppmedlemmar, Välj på kartan) så visar jag närmaste skyddsrum för var och en.",
    );
  } else {
    if (set.source === "exempel") parts.push("OBS: Exempeldata – inte riktiga skyddsrum. Riktiga uppgifter från MCF kunde inte hämtas.");
    parts.push("Närmaste skyddsrum:");
    for (const info of infos) parts.push(`- ${placeTitle(info.place)}: ${nearestText(info)}.`);
    const missing = placesWithoutShelter(infos);
    if (missing.length > 0) {
      parts.push(`OBS, inget skyddsrum närmare än ${radiusMeters} meter fågelvägen: ${missing.map((m) => placeTitle(m.place)).join(", ")}. Prata om vad ni gör där, till exempel vilket annat skyddande utrymme som finns.`);
    }
    parts.push(`${DISTANCE_NOTE} Källa: ${sourceText(set)}.`);
  }
  parts.push(SHELTER_REMINDER);
  parts.push(SHELTER_CONTENT_NOTE);
  parts.push(`Ta med till skyddsrummet (ett urval enligt MCF): ${SHELTER_BRING_LIST}.`);
  parts.push(SHELTER_USE_NOTE);
  return parts.join("\n\n");
}
