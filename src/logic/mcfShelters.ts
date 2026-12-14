// Fetches shelters from MCF's open API (OGC API Features). Used by the backend and, as a reserve, by the browser.
// The fetch function is passed in so that tests never touch the network.
import { parseShelterGeoJson, type Bbox, type Shelter } from "./shelterGeo";

const MCF_HOST = "inspire.mcf.se";
export const MCF_ITEMS_URL = `https://${MCF_HOST}/skyddsrum/ogc/features/v1/collections/US_civilProtectionSite/items`;
export const MCF_PAGE_LIMIT = 100;
export const MCF_MAX_PAGES = 10;
export const MCF_TIMEOUT_MS = 8000;

/** The small part of fetch() that is used here. Works with global fetch in both the browser and Node. */
export type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export type McfOptions = { maxPages?: number; timeoutMs?: number };

export type McfResult = {
  shelters: Shelter[];
  /** True if there were more pages than maxPages. Then the nearest shelter may be missing. */
  truncated: boolean;
  matched: number | null;
};

export function mcfUrl(bbox: Bbox): string {
  return `${MCF_ITEMS_URL}?f=application/geo%2Bjson&bbox=${bbox.join(",")}&limit=${MCF_PAGE_LIMIT}`;
}

/** Only follow "next" links that stay on MCF's server. */
function isMcfUrl(href: string): boolean {
  try {
    const u = new URL(href);
    return u.protocol === "https:" && u.hostname === MCF_HOST;
  } catch {
    return false;
  }
}

/** Fetches all pages (up to maxPages) for the box. Throws an Error if MCF does not answer or answers badly. */
export async function fetchMcfShelters(bbox: Bbox, fetchFn: FetchLike, options: McfOptions = {}): Promise<McfResult> {
  const maxPages = options.maxPages ?? MCF_MAX_PAGES;
  const timeoutMs = options.timeoutMs ?? MCF_TIMEOUT_MS;
  const byId = new Map<string, Shelter>();
  let url: string | null = mcfUrl(bbox);
  let matched: number | null = null;
  let pages = 0;
  while (url !== null && pages < maxPages) {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`MCF svarade med status ${res.status}`);
    const page = parseShelterGeoJson(await res.json());
    pages += 1;
    matched ??= page.matched;
    for (const s of page.shelters) byId.set(s.id, s);
    url = page.next !== null && isMcfUrl(page.next) && page.shelters.length > 0 ? page.next : null;
  }
  return { shelters: [...byId.values()], truncated: url !== null, matched };
}

export const TRUNCATED_NOTE =
  "Området har så många skyddsrum att inte alla hämtades. Det närmaste skyddsrummet kan saknas i listan.";
