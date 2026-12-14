import { useEffect, useMemo, useSyncExternalStore } from "react";
import { analyzeGroupShelters, groupPlaces, placesKey, type PlaceShelterInfo } from "../logic/groupShelters";
import { ensureShelterSet, getShelterSnapshot, subscribeShelters } from "../logic/shelterClient";
import type { ShelterResponse } from "../logic/shelterGeo";
import type { AppState } from "../types";

export type GroupShelters = {
  loading: boolean;
  /** Null until shelters are fetched, or if no place has a point on the map. */
  set: ShelterResponse | null;
  infos: PlaceShelterInfo[];
  hasPlaces: boolean;
};

/** Fetches shelters around the group's places (when `enabled`) and returns the nearest one per place. */
export function useGroupShelters(state: AppState, enabled: boolean): GroupShelters {
  const places = useMemo(() => groupPlaces(state), [state]);
  const key = placesKey(places);
  const set = useSyncExternalStore(
    subscribeShelters,
    () => getShelterSnapshot(key),
    () => null,
  );
  useEffect(() => {
    if (enabled && places.length > 0) void ensureShelterSet(state);
    // The places (key) decide what is fetched, not the rest of the state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  const infos = useMemo(() => (set ? analyzeGroupShelters(places, set.shelters) : []), [set, places]);
  return { loading: enabled && places.length > 0 && set === null, set, infos, hasPlaces: places.length > 0 };
}
