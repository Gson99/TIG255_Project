// Derives all map markers from app state + static data.
// Markers are never stored; they are recomputed on every render (spec section 4).
import { places } from "../data/places";
import { community, competencies } from "../data/community";
import type { AppState, MapFeature, MarkerKind } from "../types";
import { getAllResources, getCompetencyCounts, getUnlockedFeatures } from "./community";
import { getPlaceOptions, hasCoords } from "./plan";
import { getHouseholdProgress } from "./progress";
import { getDayLocation, getMyNearestShelters } from "./shelters";

export const SHELTER_POPUP =
  "Du tillhör inget särskilt skyddsrum – gå till det som är närmast där du är.";

export const SHELTER_QUEST_ID = "q-skyddsrum";

export function getMapFeatures(state: AppState): MapFeature[] {
  // Shelters nearest to home/daytime place are highlighted once the shelter quest is done.
  // Quests from the analysis, the AI or an exercise that concern shelters (mapPlace) do the same, also while they are open.
  const shelterQuests = state.customQuests.filter((q) => q.mapPlace === "shelter");
  const highlightNotes = new Map<string, string[]>();
  if (state.completedQuestIds.includes(SHELTER_QUEST_ID) || shelterQuests.length > 0) {
    for (const info of getMyNearestShelters(state.dayLocationId)) {
      const notes = highlightNotes.get(info.shelter.id) ?? [];
      notes.push(`Närmast ${info.from}`);
      highlightNotes.set(info.shelter.id, notes);
    }
  }
  const questLines = (kind: "meeting" | "backup" | "shelter") =>
    state.customQuests
      .filter((q) => q.mapPlace === kind)
      .map((q) => `${state.completedQuestIds.includes(q.id) ? "Klar" : "Att göra"}: ${q.title}`);
  const shelterLines = questLines("shelter");

  const shelters: MapFeature[] = places.shelters.map((s) => ({
    id: s.id,
    layer: "shelters",
    kind: "shelter",
    lat: s.lat,
    lng: s.lng,
    title: s.name,
    popup: SHELTER_POPUP,
    highlighted: highlightNotes.has(s.id),
    note: highlightNotes.get(s.id)?.join(" · "),
    ...(highlightNotes.has(s.id) && shelterLines.length > 0 ? { lines: shelterLines } : {}),
  }));

  const progress = getHouseholdProgress(state).total;
  const features: MapFeature[] = [
    ...shelters,
    {
      id: places.home.id,
      layer: "myPlaces",
      kind: "home",
      lat: places.home.lat,
      lng: places.home.lng,
      title: places.home.name,
      popup: `${Math.round(progress * 100)} % av hushållets förberedelser genomförda.`,
      isPrivate: true,
      progress,
    },
  ];

  const day = getDayLocation(state.dayLocationId);
  if (day) {
    features.push({
      id: day.id,
      layer: "myPlaces",
      kind: "dayLocation",
      lat: day.lat,
      lng: day.lng,
      title: day.name,
      popup: day.description ?? "",
      isPrivate: true,
    });
  }

  // Features unlocked by collective quests (data-driven: "unlockedByQuest" in places.json).
  const kindByLayer: Partial<Record<MapFeature["layer"], MarkerKind>> = {
    gathering: "gathering",
    storage: "storage",
    activities: "activity",
  };
  for (const f of getUnlockedFeatures(state)) {
    features.push({
      id: f.id,
      layer: f.layer,
      kind: kindByLayer[f.layer] ?? "gathering",
      lat: f.lat,
      lng: f.lng,
      title: f.name,
      popup: f.description ?? "",
    });
  }

  // The group's meeting place and backup meeting place (from the plan), with the quests that concern them.
  const planPlaces = [
    { kind: "meeting" as const, label: "Mötesplats", place: state.plan.meetingPlace },
    { kind: "backup" as const, label: "Reservmötesplats", place: state.plan.backupPlace },
  ];
  for (const { kind, label, place } of planPlaces) {
    // Demo map: only places from the demo data. A place picked on the real map would end up in the wrong town.
    if (!hasCoords(place) || !getPlaceOptions().some((o) => o.id === place.placeId)) continue;
    const lines = questLines(kind);
    features.push({
      id: `plan-${kind}`,
      layer: "gathering",
      kind,
      lat: place.lat,
      lng: place.lng,
      title: `${label}: ${place.name}`,
      popup: "Gruppens plats efter faran. Vid flyglarm går var och en i stället till närmaste skydd där hen är (MCF).",
      ...(lines.length > 0 ? { lines } : {}),
    });
  }

  // Shared resources: one marker per spot, listing what is there.
  const resources = getAllResources(state);
  for (const loc of community.locations) {
    const here = resources.filter((r) => r.locationId === loc.id);
    if (here.length === 0) continue;
    features.push({
      id: `res-${loc.id}`,
      layer: "resources",
      kind: "resource",
      lat: loc.lat,
      lng: loc.lng,
      title: `Delade resurser – ${loc.name}`,
      popup: "Delas med grannskapet.",
      badge: here.length,
      lines: here.map((r) => (r.isMine ? `${r.name} (du)` : r.name)),
    });
  }

  // Competencies: aggregated for the whole area, never per person.
  const counts = getCompetencyCounts(state);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total > 0) {
    features.push({
      id: "competencies-area",
      layer: "competencies",
      kind: "competency",
      lat: community.competencyMarker[0],
      lng: community.competencyMarker[1],
      title: `Kompetenser i ${places.area.name}`,
      popup: "Antal grannar per kompetens. Visas aldrig per person.",
      badge: total,
      lines: competencies.filter((c) => counts[c.id] > 0).map((c) => `${c.name}: ${counts[c.id]}`),
    });
  }

  return features;
}
