import { useEffect, useMemo, useSyncExternalStore } from "react";
import { analyzeGroupShelters, groupPlaces, placesKey, type PlaceShelterInfo } from "../logic/groupShelters";
import { ensureShelterSet, getShelterFailure, getShelterSnapshot, subscribeShelters } from "../logic/shelterClient";
import type { ShelterResponse } from "../logic/shelterGeo";
import type { AppState } from "../types";

export type GroupShelters = {
  loading: boolean;
  /** Null until shelters are fetched, if no place has a point on the map, or if the fetch failed. */
  set: ShelterResponse | null;
  /** Error text if MCF could not be reached, otherwise null. */
  error: string | null;
  infos: PlaceShelterInfo[];
  hasPlaces: boolean;
  retry: () => void;
};

/** Fetches shelters around the group's places (when `enabled`) and returns the nearest one per place. */
export function useGroupShelters(state: AppState, enabled: boolean): GroupShelters {
  const places = useMemo(() => groupPlaces(state), [state]);
  const key = placesKey(places);
  const set = useSyncExternalStore(subscribeShelters, () => getShelterSnapshot(key), () => null);
  const error = useSyncExternalStore(subscribeShelters, () => getShelterFailure(key), () => null);
  useEffect(() => {
    if (enabled && places.length > 0) void ensureShelterSet(state);
    // The places (key) decide what is fetched, not the rest of the state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  const infos = useMemo(() => (set ? analyzeGroupShelters(places, set.shelters) : []), [set, places]);
  return {
    loading: enabled && places.length > 0 && set === null && error === null,
    set,
    error,
    infos,
    hasPlaces: places.length > 0,
    retry: () => void ensureShelterSet(state),
  };
}
