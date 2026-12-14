import { describe, expect, it } from "vitest";
import sample from "./fixtures/mcf-skyddsrum-sample.json";
import { fetchMcfShelters, mcfUrl, type FetchLike } from "./mcfShelters";
import {
  bboxAround,
  bboxesAround,
  exampleResponse,
  exampleShelters,
  haversineMeters,
  nearestShelter,
  parseBbox,
  parseShelterGeoJson,
  roundBbox,
  roundMeters,
  sourceText,
  type Bbox,
} from "./shelterGeo";

describe("haversineMeters", () => {
  it("is 0 for the same point", () => {
    expect(haversineMeters(57.7, 11.95, 57.7, 11.95)).toBe(0);
  });
  it("one degree of latitude is about 111 km", () => {
    expect(haversineMeters(57, 12, 58, 12)).toBeGreaterThan(111_000);
    expect(haversineMeters(57, 12, 58, 12)).toBeLessThan(111_400);
  });
  it("Göteborg to Stockholm is about 400 km", () => {
    const d = haversineMeters(57.7089, 11.9746, 59.3293, 18.0686);
    expect(d).toBeGreaterThan(390_000);
    expect(d).toBeLessThan(410_000);
  });
});

describe("parseShelterGeoJson (riktigt utdrag från MCF)", () => {
  const page = parseShelterGeoJson(sample);
  it("läser alla poster med id, plats, kapacitet, beskrivning och datum", () => {
    expect(page.shelters).toHaveLength(6);
    expect(page.shelters[0]).toEqual({
      id: "111125-6",
      lat: 57.68988406,
      lng: 11.96495806,
      capacity: 33,
      description: "Guldheden 10:1",
      dataDate: "2026-12-13",
    });
  });
  it("koordinater läses som [longitud, latitud]", () => {
    for (const s of page.shelters) {
      expect(s.lat).toBeGreaterThan(57);
      expect(s.lng).toBeLessThan(12.1);
    }
  });
  it("följer länken med rel next och läser numberMatched", () => {
    expect(page.next).toContain("startIndex=100");
    expect(page.matched).toBe(185);
  });
  it("visar inte servicelevel eller status", () => {
    for (const s of page.shelters) expect(Object.keys(s).sort()).toEqual(["capacity", "dataDate", "description", "id", "lat", "lng"]);
  });
});

describe("parseShelterGeoJson (kantfall)", () => {
  const feature = (geometry: unknown, properties: unknown = { name: "x-1" }) => ({ type: "Feature", geometry, properties });
  it("Point fungerar som MultiPoint", () => {
    const r = parseShelterGeoJson({ features: [feature({ type: "Point", coordinates: [12, 57] })] });
    expect(r.shelters[0]).toMatchObject({ lat: 57, lng: 12, capacity: null, description: null, dataDate: null });
  });
  it("MultiPoint: första punkten", () => {
    const r = parseShelterGeoJson({ features: [feature({ type: "MultiPoint", coordinates: [[12, 57], [13, 58]] })] });
    expect(r.shelters).toHaveLength(1);
    expect(r.shelters[0].lng).toBe(12);
  });
  it("hoppar över poster utan giltig punkt eller id", () => {
    const r = parseShelterGeoJson({
      features: [
        feature({ type: "MultiPoint", coordinates: [] }),
        feature({ type: "Polygon", coordinates: [] }),
        feature({ type: "Point", coordinates: ["a", "b"] }),
        feature({ type: "Point", coordinates: [12, 99] }),
        feature({ type: "Point", coordinates: [12, 57] }, {}),
        null,
        feature(null),
      ],
    });
    expect(r.shelters).toEqual([]);
  });
  it("tom kapacitet och tom text blir null", () => {
    const r = parseShelterGeoJson({
      features: [feature({ type: "Point", coordinates: [12, 57] }, { name: "a", numberofoccupants: null, additionallocationdescription: "  " })],
    });
    expect(r.shelters[0].capacity).toBeNull();
    expect(r.shelters[0].description).toBeNull();
  });
  it("skräp och tomt svar ger tomt resultat", () => {
    for (const bad of [null, undefined, "x", 3, {}, { features: "nej" }]) {
      expect(parseShelterGeoJson(bad)).toEqual({ shelters: [], next: null, matched: null });
    }
  });
});

describe("nearestShelter och roundMeters", () => {
  const shelters = parseShelterGeoJson(sample).shelters;
  it("hittar närmaste och avståndet", () => {
    const r = nearestShelter(57.6899, 11.9649, shelters);
    expect(r?.shelter.id).toBe("111125-6");
    expect(r!.meters).toBeLessThan(30);
  });
  it("ger null utan skyddsrum", () => {
    expect(nearestShelter(57, 12, [])).toBeNull();
  });
  it("avrundar till tiotal meter", () => {
    expect(roundMeters(344)).toBe(340);
    expect(roundMeters(346)).toBe(350);
    expect(roundMeters(0)).toBe(0);
  });
});

describe("parseBbox", () => {
  it("godtar rutan från specen", () => {
    expect(parseBbox("11.95,57.69,11.98,57.71")).toEqual({ ok: true, bbox: [11.95, 57.69, 11.98, 57.71] });
  });
  it.each([
    [undefined],
    [["a"]],
    [""],
    ["1,2,3"],
    ["a,b,c,d"],
    ["11.95,57.69,11.98"],
    ["11.98,57.69,11.95,57.71"],
    ["11.95,57.71,11.98,57.69"],
    ["10,55,20,69"], // hela Sverige
    ["11.0,57.0,11.3,57.1"], // för bred
    ["11.0,57.0,11.1,57.3"], // för hög
    ["-1,0,0,1"], // utanför Sverige
    ["1e1,57,11,58"],
  ])("avvisar %s", (input) => {
    expect(parseBbox(input).ok).toBe(false);
  });
});

describe("rutor", () => {
  it("roundBbox växer utåt", () => {
    const r = roundBbox([11.951, 57.691, 11.979, 57.709]);
    expect(r).toEqual([11.95, 57.69, 11.98, 57.71]);
  });
  it("roundBbox är stabil för redan runda värden", () => {
    expect(roundBbox([11.95, 57.69, 11.98, 57.71])).toEqual([11.95, 57.69, 11.98, 57.71]);
  });
  it("bboxAround ger ungefär rätt storlek", () => {
    const b = bboxAround(57.7, 11.95, 1000);
    expect((b[3] - b[1]) * 111_320).toBeGreaterThan(1990);
    expect((b[3] - b[1]) * 111_320).toBeLessThan(2010);
  });
  it("platser nära varandra ger en ruta, platser långt ifrån varandra flera", () => {
    expect(bboxesAround([{ lat: 57.7, lng: 11.95 }, { lat: 57.71, lng: 11.96 }], 1500)).toHaveLength(1);
    const far = bboxesAround([{ lat: 57.7, lng: 11.95 }, { lat: 59.33, lng: 18.07 }], 1500);
    expect(far).toHaveLength(2);
    for (const b of far) expect(parseBbox(b.join(",")).ok).toBe(true);
  });
});

describe("exempeldata", () => {
  const bbox: Bbox = [11.95, 57.69, 11.98, 57.71];
  it("är tydligt märkt och ligger i rutan", () => {
    const r = exampleResponse(bbox, new Date("2026-12-14T10:00:00Z"));
    expect(r.source).toBe("exempel");
    expect(r.note).toMatch(/exempeldata, inte riktiga skyddsrum/i);
    expect(sourceText(r)).toBe("Exempeldata – inte riktiga skyddsrum");
    for (const s of exampleShelters(bbox)) {
      expect(s.id.startsWith("exempel-")).toBe(true);
      expect(Math.abs(s.lat - 57.7)).toBeLessThan(0.02);
    }
  });
  it("sourceText för MCF nämner källan och datum", () => {
    const r = { source: "mcf" as const, fetchedAt: "2026-12-14T10:00:00Z", shelters: parseShelterGeoJson(sample).shelters };
    expect(sourceText(r)).toBe("MCF, öppna data om skyddsrum (uppgifter från 2026-12-13)");
  });
});

describe("fetchMcfShelters (utan nätverk)", () => {
  const bbox: Bbox = [11.95, 57.69, 11.98, 57.71];
  const json = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body });

  it("bygger URL:en enligt specen", () => {
    expect(mcfUrl(bbox)).toBe(
      "https://inspire.mcf.se/skyddsrum/ogc/features/v1/collections/US_civilProtectionSite/items?f=application/geo%2Bjson&bbox=11.95,57.69,11.98,57.71&limit=100",
    );
  });

  it("följer next-länkar och slår ihop sidor", async () => {
    const urls: string[] = [];
    const page2 = { features: [{ geometry: { type: "Point", coordinates: [12, 57.7] }, properties: { name: "p2" } }], links: [] };
    const fetchFn: FetchLike = async (url) => {
      urls.push(url);
      return json(urls.length === 1 ? sample : page2);
    };
    const r = await fetchMcfShelters(bbox, fetchFn);
    expect(urls).toHaveLength(2);
    expect(urls[1]).toContain("startIndex=100");
    expect(r.shelters).toHaveLength(7);
    expect(r.truncated).toBe(false);
    expect(r.matched).toBe(185);
  });

  it("stannar vid maxPages och markerar att listan är avkortad", async () => {
    let calls = 0;
    const fetchFn: FetchLike = async () => (calls++, json(sample));
    const r = await fetchMcfShelters(bbox, fetchFn, { maxPages: 3 });
    expect(calls).toBe(3);
    expect(r.truncated).toBe(true);
  });

  it("följer inte länkar till andra servrar", async () => {
    let calls = 0;
    const evil = { ...sample, links: [{ rel: "next", href: "https://example.com/steal" }] };
    const fetchFn: FetchLike = async () => (calls++, json(evil));
    await fetchMcfShelters(bbox, fetchFn);
    expect(calls).toBe(1);
  });

  it("kastar fel vid HTTP-fel och vid nätverksfel", async () => {
    await expect(fetchMcfShelters(bbox, async () => json({}, false, 503))).rejects.toThrow(/503/);
    await expect(
      fetchMcfShelters(bbox, async () => {
        throw new Error("nät");
      }),
    ).rejects.toThrow("nät");
  });
});
