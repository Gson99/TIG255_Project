// Loads shelters in the browser: our backend first, then MCF directly (their API allows CORS).
// Only real data from MCF is ever shown. If neither answers, the caller gets an error, never made-up shelters.
// Also keeps the latest result for the group's places in memory so that the AI context can use it without waiting.
import { SHELTER_BACKEND_TIMEOUT_MS, SHELTER_BBOX_MARGIN_METERS } from "../config";
import type { AppState } from "../types";
import { groupPlaces, placesKey } from "./groupShelters";
import { fetchMcfShelters, TRUNCATED_NOTE, type FetchLike } from "./mcfShelters";
import { bboxesAround, bboxKey, roundBbox, SHELTER_ERROR_TEXT, type Bbox, type Shelter, type ShelterResponse } from "./shelterGeo";

const defaultFetch: FetchLike = (url, init) => fetch(url, init);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Checks that an answer from our backend has the expected shape. Anything else is treated as "backend not reachable". */
export function readShelterResponse(value: unknown): ShelterResponse | null {
  if (!isRecord(value) || value.source !== "mcf" || !Array.isArray(value.shelters)) return null;
  if (typeof value.fetchedAt !== "string") return null;
  const shelters: Shelter[] = [];
  for (const s of value.shelters) {
    if (!isRecord(s) || typeof s.id !== "string" || typeof s.lat !== "number" || typeof s.lng !== "number") return null;
    shelters.push({
      id: s.id,
      lat: s.lat,
      lng: s.lng,
      capacity: typeof s.capacity === "number" ? s.capacity : null,
      description: typeof s.description === "string" ? s.description : null,
      dataDate: typeof s.dataDate === "string" ? s.dataDate : null,
    });
  }
  return { source: "mcf", fetchedAt: value.fetchedAt, shelters, note: typeof value.note === "string" ? value.note : null };
}

/** One box: backend, then MCF directly. Throws an Error with a Swedish message if neither gives real data. */
export async function loadShelters(bbox: Bbox, fetchFn: FetchLike = defaultFetch): Promise<ShelterResponse> {
  const box = roundBbox(bbox);
  try {
    const res = await fetchFn(`/api/shelters?bbox=${box.join(",")}`, { signal: AbortSignal.timeout(SHELTER_BACKEND_TIMEOUT_MS) });
    if (res.ok) {
      const parsed = readShelterResponse(await res.json());
      if (parsed) return parsed;
    }
  } catch {
    // The backend is not running or does not answer: ask MCF directly.
  }
  try {
    const r = await fetchMcfShelters(box, fetchFn);
    return { source: "mcf", fetchedAt: new Date().toISOString(), shelters: r.shelters, note: r.truncated ? TRUNCATED_NOTE : null };
  } catch {
    throw new Error(SHELTER_ERROR_TEXT);
  }
}

/** Remembered answers per box for the map view, so panning back and forth does not fetch again. */
const areaCache = new Map<string, ShelterResponse>();
const AREA_CACHE_MAX = 100;

/** Shelters inside one map area (the visible part of the map). Throws like loadShelters. */
export async function loadAreaShelters(bbox: Bbox, fetchFn: FetchLike = defaultFetch): Promise<ShelterResponse> {
  const key = bboxKey(roundBbox(bbox));
  const hit = areaCache.get(key);
  if (hit) return hit;
  const r = await loadShelters(bbox, fetchFn);
  if (areaCache.size >= AREA_CACHE_MAX) areaCache.delete(areaCache.keys().next().value as string);
  areaCache.set(key, r);
  return r;
}

/** Shelters around all of the group's places. Throws if any area could not be fetched: no half answers. */
export async function loadGroupShelters(
  points: { lat: number; lng: number }[],
  fetchFn: FetchLike = defaultFetch,
): Promise<ShelterResponse | null> {
  if (points.length === 0) return null;
  const boxes = bboxesAround(points, SHELTER_BBOX_MARGIN_METERS);
  const parts = await Promise.all(boxes.map((b) => loadShelters(b, fetchFn)));
  const byId = new Map<string, Shelter>();
  for (const p of parts) for (const s of p.shelters) byId.set(s.id, s);
  const note = parts.map((p) => p.note).find((n) => n !== null) ?? null;
  return { source: "mcf", fetchedAt: parts[0].fetchedAt, shelters: [...byId.values()], note };
}

// ---------- Latest result in memory ----------

type Snapshot = { key: string; set: ShelterResponse };

/** How long the AI chat waits for shelter data before it sends the question without it. */
export const CHAT_SHELTER_WAIT_MS = 3000;
let snapshot: Snapshot | null = null;
/** The places key whose last fetch failed, with the error text. Cleared by a new attempt. */
let failure: { key: string; message: string } | null = null;
let pending: { key: string; promise: Promise<ShelterResponse | null> } | null = null;
const listeners = new Set<() => void>();

export function subscribeShelters(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The latest fetched shelters, if they were fetched for these places. Otherwise null. */
export function getShelterSnapshot(key: string): ShelterResponse | null {
  return snapshot !== null && snapshot.key === key ? snapshot.set : null;
}

/** The error text if the last fetch for these places failed, otherwise null. */
export function getShelterFailure(key: string): string | null {
  return failure !== null && failure.key === key ? failure.message : null;
}

/** The stored result for the group's current places, or null if none has been fetched for them. */
export function getLatestShelterSnapshot(state: AppState): ShelterResponse | null {
  return getShelterSnapshot(placesKey(groupPlaces(state)));
}

/**
 * Fetches shelters for the group's places (once per set of places) and remembers them.
 * Resolves to null if no place has a point or if MCF could not be reached (see getShelterFailure). Never throws.
 */
export function ensureShelterSet(state: AppState, fetchFn?: FetchLike): Promise<ShelterResponse | null> {
  const refs = groupPlaces(state);
  if (refs.length === 0) return Promise.resolve(null);
  const key = placesKey(refs);
  const have = getShelterSnapshot(key);
  if (have) return Promise.resolve(have);
  if (pending && pending.key === key) return pending.promise;
  if (failure?.key === key) failure = null;
  const promise = loadGroupShelters(refs, fetchFn)
    .then((set) => {
      if (set) snapshot = { key, set };
      return set;
    })
    .catch((e: unknown) => {
      failure = { key, message: e instanceof Error ? e.message : SHELTER_ERROR_TEXT };
      return null;
    })
    .finally(() => {
      if (pending && pending.key === key) pending = null;
      listeners.forEach((l) => l());
    });
  pending = { key, promise };
  listeners.forEach((l) => l());
  return promise;
}

/**
 * Like ensureShelterSet, but waits at most `ms`. If the data is not ready in time, `set` is whatever is stored
 * (possibly null) and `timedOut` is true. The fetch keeps going in the background.
 */
export async function ensureShelterSetWithin(
  state: AppState,
  ms: number = CHAT_SHELTER_WAIT_MS,
  fetchFn?: FetchLike,
): Promise<{ set: ShelterResponse | null; timedOut: boolean }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), ms);
  });
  try {
    const r = await Promise.race([ensureShelterSet(state, fetchFn), timeout]);
    if (r === "timeout") return { set: getLatestShelterSnapshot(state), timedOut: true };
    return { set: r, timedOut: false };
  } finally {
    clearTimeout(timer);
  }
}

/** Forget the stored result (tests, and when the user deletes all data). */
export function clearShelterSnapshot(): void {
  snapshot = null;
  failure = null;
  pending = null;
  areaCache.clear();
  listeners.forEach((l) => l());
}
