// Shelter data from MCF (spec 8). Pure code shared by the frontend and the backend (server/shelters.ts):
// no DOM, no Node-only APIs, no network. Fetching is in mcfShelters.ts.

/** [west, south, east, north] in degrees. */
export type Bbox = [number, number, number, number];

export type Shelter = {
  /** MCF's id number for the shelter (properties.name). */
  id: string;
  lat: number;
  lng: number;
  /** Number of places (numberofoccupants). */
  capacity: number | null;
  /** Property designation such as "Guldheden 10:1". Not a street address. */
  description: string | null;
  /** Date of the data (beginlifespanversion), as YYYY-MM-DD. */
  dataDate: string | null;
};

/** "mcf" = real data from MCF. "exempel" = made-up example data, NOT real shelters. */
export type ShelterSource = "mcf" | "exempel";

export type ShelterResponse = {
  source: ShelterSource;
  fetchedAt: string;
  shelters: Shelter[];
  note: string | null;
};

/** The widest area (in degrees) that may be asked for. Never the whole of Sweden. */
export const MAX_BBOX_DEGREES = 0.2;
/** Sweden with a margin. A bbox must lie inside this. */
const SWEDEN: Bbox = [10, 55, 25, 70];

export const MCF_SOURCE_LABEL = "MCF, öppna data om skyddsrum";
export const EXAMPLE_SOURCE_LABEL = "Exempeldata – inte riktiga skyddsrum";
export const EXAMPLE_NOTE =
  "Det här är exempeldata, inte riktiga skyddsrum. Riktiga uppgifter från MCF kunde inte hämtas just nu.";

// ---------- Distance ----------

/** Straight-line distance over the earth's surface (haversine), in metres. Not a walking distance. */
export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, a)));
}

export type NearestResult = { shelter: Shelter; meters: number };

export function nearestShelter(lat: number, lng: number, shelters: Shelter[]): NearestResult | null {
  let best: NearestResult | null = null;
  for (const s of shelters) {
    const meters = haversineMeters(lat, lng, s.lat, s.lng);
    if (best === null || meters < best.meters) best = { shelter: s, meters };
  }
  return best;
}

/** 340 -> "340", 1234 -> "1 230". Rounded to ten metres: the figure is approximate anyway. */
export function roundMeters(meters: number): number {
  return Math.max(0, Math.round(meters / 10) * 10);
}

// ---------- Parsing the GeoJSON ----------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validCoord(lng: unknown, lat: unknown): lng is number {
  return (
    typeof lng === "number" && typeof lat === "number" && Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  );
}

/** GeoJSON order is [longitude, latitude]. MultiPoint: the first point. Point is accepted too. */
function firstPoint(geometry: unknown): { lat: number; lng: number } | null {
  if (!isRecord(geometry) || !Array.isArray(geometry.coordinates)) return null;
  const c = geometry.coordinates;
  const pair = geometry.type === "Point" ? c : geometry.type === "MultiPoint" ? c[0] : null;
  if (!Array.isArray(pair) || !validCoord(pair[0], pair[1])) return null;
  return { lat: pair[1] as number, lng: pair[0] };
}

/** "20261213" -> "2026-12-13". Anything else is kept as text, empty gives null. */
function toDate(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(value.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : value.trim();
}

function toId(props: Record<string, unknown>, featureId: unknown): string | null {
  for (const v of [props.name, props.id, featureId]) {
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return null;
}

export type ParsedPage = {
  shelters: Shelter[];
  /** URL of the next page (links with rel "next"), or null. */
  next: string | null;
  /** numberMatched from the answer, if present. */
  matched: number | null;
};

/**
 * Turns one GeoJSON page from MCF into shelters. Features without a usable point or id are skipped.
 * servicelevel and status are deliberately NOT read: MCF has not explained what they mean.
 */
export function parseShelterGeoJson(json: unknown): ParsedPage {
  if (!isRecord(json) || !Array.isArray(json.features)) return { shelters: [], next: null, matched: null };
  const shelters: Shelter[] = [];
  for (const f of json.features) {
    if (!isRecord(f)) continue;
    const point = firstPoint(f.geometry);
    const props = isRecord(f.properties) ? f.properties : {};
    const id = toId(props, f.id);
    if (!point || !id) continue;
    const cap = props.numberofoccupants;
    const desc = props.additionallocationdescription;
    shelters.push({
      id,
      lat: point.lat,
      lng: point.lng,
      capacity: typeof cap === "number" && Number.isFinite(cap) && cap >= 0 ? cap : null,
      description: typeof desc === "string" && desc.trim() ? desc.trim() : null,
      dataDate: toDate(props.beginlifespanversion),
    });
  }
  const links = Array.isArray(json.links) ? json.links : [];
  const nextLink = links.find((l) => isRecord(l) && l.rel === "next" && typeof l.href === "string");
  return {
    shelters,
    next: isRecord(nextLink) ? (nextLink.href as string) : null,
    matched: typeof json.numberMatched === "number" ? json.numberMatched : null,
  };
}

// ---------- Bounding boxes ----------

export type BboxCheck = { ok: true; bbox: Bbox } | { ok: false; message: string };

/** Reads "väst,syd,öst,norr" and checks that it is numbers, inside Sweden and not larger than MAX_BBOX_DEGREES. */
export function parseBbox(text: unknown): BboxCheck {
  if (typeof text !== "string") return { ok: false, message: "bbox saknas. Skriv bbox=väst,syd,öst,norr (grader)." };
  const parts = text.split(",");
  if (parts.length !== 4 || parts.some((p) => !/^-?\d+(\.\d+)?$/.test(p.trim()))) {
    return { ok: false, message: "bbox måste vara fyra tal: väst,syd,öst,norr." };
  }
  const [w, s, e, n] = parts.map(Number);
  if (!(w < e) || !(s < n)) return { ok: false, message: "bbox: väst måste vara mindre än öst och syd mindre än norr." };
  if (e - w > MAX_BBOX_DEGREES || n - s > MAX_BBOX_DEGREES) {
    return { ok: false, message: `bbox är för stor (högst ${MAX_BBOX_DEGREES} × ${MAX_BBOX_DEGREES} grader).` };
  }
  if (w < SWEDEN[0] || e > SWEDEN[2] || s < SWEDEN[1] || n > SWEDEN[3]) {
    return { ok: false, message: "bbox ligger utanför Sverige." };
  }
  return { ok: true, bbox: [w, s, e, n] };
}

const GRID = 100; // 0.01 degrees, about 1 km

/** Grows the box outwards to a 0.01-degree grid, so that nearby requests share a cache entry and nothing is cut off. */
export function roundBbox(b: Bbox): Bbox {
  const down = (x: number) => Math.round((Math.floor(x * GRID + 1e-9) / GRID) * 1e6) / 1e6;
  const up = (x: number) => Math.round((Math.ceil(x * GRID - 1e-9) / GRID) * 1e6) / 1e6;
  return [down(b[0]), down(b[1]), up(b[2]), up(b[3])];
}

export function bboxKey(b: Bbox): string {
  return b.map((x) => x.toFixed(2)).join(",");
}

export function bboxCenter(b: Bbox): { lat: number; lng: number } {
  return { lat: (b[1] + b[3]) / 2, lng: (b[0] + b[2]) / 2 };
}

const METERS_PER_DEGREE_LAT = 111_320;

/** A box around one point with a margin in metres. */
export function bboxAround(lat: number, lng: number, marginMeters: number): Bbox {
  const dLat = marginMeters / METERS_PER_DEGREE_LAT;
  const dLng = marginMeters / (METERS_PER_DEGREE_LAT * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  return [lng - dLng, lat - dLat, lng + dLng, lat + dLat];
}

function union(a: Bbox, b: Bbox): Bbox {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

function overlaps(a: Bbox, b: Bbox): boolean {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
}

function small(b: Bbox): boolean {
  return b[2] - b[0] <= MAX_BBOX_DEGREES - 0.02 && b[3] - b[1] <= MAX_BBOX_DEGREES - 0.02;
}

/**
 * Boxes (with margin) that cover all points. Boxes that overlap are merged as long as the result stays small,
 * so members who live in different towns give several requests instead of one huge one.
 */
export function bboxesAround(points: { lat: number; lng: number }[], marginMeters: number): Bbox[] {
  let boxes = points.map((p) => bboxAround(p.lat, p.lng, marginMeters));
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const u = union(boxes[i], boxes[j]);
        if (overlaps(boxes[i], boxes[j]) && small(u)) {
          boxes = [...boxes.filter((_, k) => k !== i && k !== j), u];
          merged = true;
          break outer;
        }
      }
    }
  }
  return boxes.map(roundBbox);
}

// ---------- Example data (used only when the real data cannot be fetched) ----------

// Offsets in metres from the centre of the box: east, north.
const EXAMPLE_OFFSETS: [number, number][] = [
  [150, -200],
  [-400, 300],
  [700, 100],
  [-900, -600],
  [1200, 800],
  [-1300, 900],
];

/** Made-up shelters around the middle of the box. The ids start with "exempel-" and the capacity is invented. */
export function exampleShelters(bbox: Bbox): Shelter[] {
  const c = bboxCenter(bbox);
  const mPerLng = METERS_PER_DEGREE_LAT * Math.cos((c.lat * Math.PI) / 180);
  return EXAMPLE_OFFSETS.map(([east, north], i) => ({
    id: `exempel-${i + 1}`,
    lat: c.lat + north / METERS_PER_DEGREE_LAT,
    lng: c.lng + east / mPerLng,
    capacity: 50 + i * 25,
    description: "Exempeldata",
    dataDate: null,
  }));
}

export function exampleResponse(bbox: Bbox, now: Date = new Date()): ShelterResponse {
  return { source: "exempel", fetchedAt: now.toISOString(), shelters: exampleShelters(bbox), note: EXAMPLE_NOTE };
}

/** Text such as "MCF, öppna data om skyddsrum (uppgifter från 2026-12-13)" or "Exempeldata – inte riktiga skyddsrum". */
export function sourceText(r: Pick<ShelterResponse, "source" | "fetchedAt" | "shelters">): string {
  if (r.source === "exempel") return EXAMPLE_SOURCE_LABEL;
  const dates = r.shelters.map((s) => s.dataDate).filter((d): d is string => d !== null);
  const latest = dates.length > 0 ? dates.reduce((a, b) => (a > b ? a : b)) : r.fetchedAt.slice(0, 10);
  return `${MCF_SOURCE_LABEL} (uppgifter från ${latest})`;
}
