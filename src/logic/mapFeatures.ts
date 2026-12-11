// Derives all map markers from app state + static data.
// Markers are never stored; they are recomputed on every render (spec section 4).
import { places } from "../data/places";
import { community, competencies } from "../data/community";
import type { AppState, MapFeature, MarkerKind } from "../types";
import { getAllResources, getCompetencyCounts, getUnlockedFeatures } from "./community";
import { getHouseholdProgress } from "./progress";
import { getDayLocation, getMyNearestShelters } from "./shelters";

export const SHELTER_POPUP =
  "Du tillhör inget särskilt skyddsrum – gå till det som är närmast där du är.";

export const SHELTER_QUEST_ID = "q-skyddsrum";

export function getMapFeatures(state: AppState): MapFeature[] {
  // Shelters nearest to home/daytime place are highlighted once the shelter quest is done.
  const highlightNotes = new Map<string, string[]>();
  if (state.completedQuestIds.includes(SHELTER_QUEST_ID)) {
    for (const info of getMyNearestShelters(state.dayLocationId)) {
      const notes = highlightNotes.get(info.shelter.id) ?? [];
      notes.push(`Närmast ${info.from}`);
      highlightNotes.set(info.shelter.id, notes);
    }
  }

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
