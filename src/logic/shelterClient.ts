// Loads shelters in the browser: our backend first, then MCF directly (their API allows CORS), then example data.
// Also keeps the latest result in memory so that the AI context and the simulated guide can use it without waiting.
import { SHELTER_BACKEND_TIMEOUT_MS, SHELTER_BBOX_MARGIN_METERS } from "../config";
import type { AppState } from "../types";
import { groupPlaces, placesKey } from "./groupShelters";
import { fetchMcfShelters, TRUNCATED_NOTE, type FetchLike } from "./mcfShelters";
import { bboxesAround, EXAMPLE_NOTE, exampleResponse, roundBbox, type Bbox, type Shelter, type ShelterResponse } from "./shelterGeo";

const defaultFetch: FetchLike = (url, init) => fetch(url, init);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Checks that an answer from our backend has the expected shape. Anything else is treated as "backend not reachable". */
export function readShelterResponse(value: unknown): ShelterResponse | null {
  if (!isRecord(value) || (value.source !== "mcf" && value.source !== "exempel") || !Array.isArray(value.shelters)) return null;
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
  return { source: value.source, fetchedAt: value.fetchedAt, shelters, note: typeof value.note === "string" ? value.note : null };
}

/** One box: backend, then MCF directly, then example data (clearly marked). Never throws. */
export async function loadShelters(bbox: Bbox, fetchFn: FetchLike = defaultFetch): Promise<ShelterResponse> {
  const box = roundBbox(bbox);
  let fromBackend: ShelterResponse | null = null;
  try {
    const res = await fetchFn(`/api/shelters?bbox=${box.join(",")}`, { signal: AbortSignal.timeout(SHELTER_BACKEND_TIMEOUT_MS) });
    if (res.ok) {
      const parsed = readShelterResponse(await res.json());
      // The backend answers with example data when it could not reach MCF: then try MCF directly.
      if (parsed && parsed.source === "mcf") return parsed;
      fromBackend = parsed;
    }
  } catch {
    // The backend is not running or does not answer: ask MCF directly.
  }
  try {
    const r = await fetchMcfShelters(box, fetchFn);
    return { source: "mcf", fetchedAt: new Date().toISOString(), shelters: r.shelters, note: r.truncated ? TRUNCATED_NOTE : null };
  } catch {
    return fromBackend ?? exampleResponse(box);
  }
}

/**
 * Shelters around all of the group's places. If any area could only be answered with example data, the whole
 * result is marked as example data: real and made-up shelters are never mixed.
 */
export async function loadGroupShelters(
  points: { lat: number; lng: number }[],
  fetchFn: FetchLike = defaultFetch,
): Promise<ShelterResponse | null> {
  if (points.length === 0) return null;
  const boxes = bboxesAround(points, SHELTER_BBOX_MARGIN_METERS);
  const parts = await Promise.all(boxes.map((b) => loadShelters(b, fetchFn)));
  if (parts.some((p) => p.source === "exempel")) {
    const shelters = parts.flatMap((p, i) => (p.source === "exempel" ? p.shelters : exampleResponse(boxes[i]).shelters));
    return { source: "exempel", fetchedAt: parts[0].fetchedAt, shelters, note: EXAMPLE_NOTE };
  }
  const byId = new Map<string, Shelter>();
  for (const p of parts) for (const s of p.shelters) byId.set(s.id, s);
  const note = parts.map((p) => p.note).find((n) => n !== null) ?? null;
  return { source: "mcf", fetchedAt: parts[0].fetchedAt, shelters: [...byId.values()], note };
}

// ---------- Latest result in memory ----------

type Snapshot = { key: string; set: ShelterResponse; at: number };

/** Example data is only kept for a short while: after this a new call tries to fetch real data again. */
export const EXAMPLE_RETRY_MS = 60_000;
/** How long the AI chat waits for shelter data before it sends the question without it. */
export const CHAT_SHELTER_WAIT_MS = 3000;
let snapshot: Snapshot | null = null;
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

/** The stored result for the group's current places, or null if none has been fetched for them. */
export function getLatestShelterSnapshot(state: AppState): ShelterResponse | null {
  return getShelterSnapshot(placesKey(groupPlaces(state)));
}

/** Fetches shelters for the group's places (once per set of places) and remembers them. Null if no place has a point. */
export function ensureShelterSet(state: AppState, fetchFn?: FetchLike): Promise<ShelterResponse | null> {
  const refs = groupPlaces(state);
  if (refs.length === 0) return Promise.resolve(null);
  const key = placesKey(refs);
  const have = getShelterSnapshot(key);
  const fresh = snapshot !== null && Date.now() - snapshot.at < EXAMPLE_RETRY_MS;
  if (have && (have.source === "mcf" || fresh)) return Promise.resolve(have);
  if (pending && pending.key === key) return pending.promise;
  const promise = loadGroupShelters(refs, fetchFn).then((set) => {
    if (set) snapshot = { key, set, at: Date.now() };
    if (pending && pending.key === key) pending = null;
    listeners.forEach((l) => l());
    return set;
  });
  pending = { key, promise };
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
  pending = null;
  listeners.forEach((l) => l());
}
