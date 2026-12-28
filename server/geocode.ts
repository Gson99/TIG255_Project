// Looks up a place name in OpenStreetMap (Nominatim) for the map (persona test 2026-12-22).
// Nominatim's rules: a User-Agent that names the app, at most one request per second, and caching of answers.
// Only the place text is sent. No user name or e-mail goes in the request.
import { cleanPlaceQuery, isLookupWorthy, parseNominatim, type PlaceHit } from "../src/logic/placeLookup";

export const GEOCODE_CACHE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const MIN_INTERVAL_MS = 1100;
const USER_AGENT = "Nara-krisberedskap-skolprojekt/1.0";

type FetchFn = (url: string, init?: RequestInit) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export interface GeocodeService {
  search(text: string): Promise<PlaceHit[]>;
}

export function createGeocodeService(options: { fetchFn?: FetchFn; now?: () => number; timeoutMs?: number } = {}): GeocodeService {
  const fetchFn: FetchFn = options.fetchFn ?? ((url, init) => fetch(url, init));
  const now = options.now ?? Date.now;
  const cache = new Map<string, { at: number; hits: PlaceHit[] }>();
  // One request at a time, at least MIN_INTERVAL_MS apart.
  let queue: Promise<unknown> = Promise.resolve();
  let lastAt = 0;

  async function lookup(query: string): Promise<PlaceHit[]> {
    const wait = lastAt + MIN_INTERVAL_MS - now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastAt = now();
    const url =
      "https://nominatim.openstreetmap.org/search?" +
      new URLSearchParams({ q: query, countrycodes: "se", format: "jsonv2", addressdetails: "1", limit: "3", "accept-language": "sv" });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
    try {
      const res = await fetchFn(url, { headers: { "User-Agent": USER_AGENT }, signal: controller.signal });
      if (!res.ok) throw new Error("Nominatim svarade inte");
      return parseNominatim(await res.json());
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async search(text: string) {
      const query = cleanPlaceQuery(text);
      if (!isLookupWorthy(query)) return [];
      const key = query.toLowerCase();
      const hit = cache.get(key);
      if (hit && now() - hit.at < GEOCODE_CACHE_MS) return hit.hits;
      const job = queue.then(() => lookup(query));
      queue = job.catch(() => undefined);
      const hits = await job;
      if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value as string);
      cache.set(key, { at: now(), hits });
      return hits;
    },
  };
}
