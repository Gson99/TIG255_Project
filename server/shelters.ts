import { fetchMcfShelters, TRUNCATED_NOTE, type FetchLike } from "../src/logic/mcfShelters";
import { bboxKey, exampleResponse, roundBbox, type Bbox, type ShelterResponse } from "../src/logic/shelterGeo";

export const SHELTER_CACHE_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;

export interface ShelterService {
  get(bbox: Bbox): Promise<ShelterResponse>;
}

export interface ShelterServiceOptions {
  fetchFn?: FetchLike;
  now?: () => number;
  ttlMs?: number;
  maxPages?: number;
  timeoutMs?: number;
}

/**
 * Fetches shelters from MCF with a 24-hour in-memory cache per (rounded) box.
 * If MCF does not answer, clearly marked example data is returned (and not cached).
 */
export function createShelterService(options: ShelterServiceOptions = {}): ShelterService {
  const fetchFn: FetchLike = options.fetchFn ?? ((url, init) => fetch(url, init));
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? SHELTER_CACHE_MS;
  const cache = new Map<string, { at: number; response: ShelterResponse }>();
  const inFlight = new Map<string, Promise<ShelterResponse>>();

  async function load(bbox: Bbox): Promise<ShelterResponse> {
    try {
      const r = await fetchMcfShelters(bbox, fetchFn, { maxPages: options.maxPages, timeoutMs: options.timeoutMs });
      return {
        source: "mcf",
        fetchedAt: new Date(now()).toISOString(),
        shelters: r.shelters,
        note: r.truncated ? TRUNCATED_NOTE : null,
      };
    } catch {
      return exampleResponse(bbox, new Date(now()));
    }
  }

  return {
    async get(requested) {
      const bbox = roundBbox(requested);
      const key = bboxKey(bbox);
      const hit = cache.get(key);
      if (hit && now() - hit.at < ttlMs) return hit.response;
      const running = inFlight.get(key);
      if (running) return running;
      const promise = load(bbox).then((response) => {
        if (response.source === "mcf") {
          if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value as string);
          cache.set(key, { at: now(), response });
        }
        return response;
      });
      inFlight.set(key, promise);
      try {
        return await promise;
      } finally {
        inFlight.delete(key);
      }
    },
  };
}
