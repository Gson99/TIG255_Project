import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import type { AppState } from "../types";
import { cleanPlaceQuery, isLookupWorthy, parseNominatim, setPlacePoint, unlocatedPlaces } from "./placeLookup";
import { createGeocodeService } from "../../server/geocode";

const withPlaces: AppState = {
  ...defaultState,
  profile: {
    ...defaultState.profile,
    members: [
      { id: "a", name: "Ahmed", places: [{ kind: "skola", description: "skola i Angered" }, { kind: "hem", description: "Hemma", lat: 57.8, lng: 12.0 }] },
    ],
  },
};

describe("platser till kartan (persona test Ahmed och Fatima 2026-12-22)", () => {
  it("keeps only the place name", () => {
    expect(cleanPlaceQuery("skola i Angered")).toBe("Angered");
    expect(cleanPlaceQuery("jobbar på Lindholmen.")).toBe("Lindholmen");
    expect(cleanPlaceQuery("Hvitfeldtska gymnasiet")).toBe("Hvitfeldtska gymnasiet");
    expect(isLookupWorthy("Buss")).toBe(false);
    expect(isLookupWorthy("Angered")).toBe(true);
  });

  it("parses Nominatim into short names", () => {
    const hits = parseNominatim([
      { lat: "57.797", lon: "12.049", name: "Angered", display_name: "Angered, Nordost, Göteborg, Sverige", address: { city: "Göteborg" } },
      { lat: "x", lon: "1", name: "Bad" },
    ]);
    expect(hits).toEqual([{ label: "Angered, Göteborg", lat: 57.797, lng: 12.049 }]);
  });

  it("lists places without a point and saves a confirmed point", () => {
    const list = unlocatedPlaces(withPlaces);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ memberName: "Ahmed", kind: "skola", placeIndex: 0 });
    const next = setPlacePoint(withPlaces, "a", 0, 57.797, 12.049);
    expect(unlocatedPlaces(next)).toHaveLength(0);
  });

  it("sends only the place text and caches the answer", async () => {
    const urls: string[] = [];
    const service = createGeocodeService({
      fetchFn: async (url) => {
        urls.push(url);
        return { ok: true, json: async () => [{ lat: "57.797", lon: "12.049", name: "Angered", address: { city: "Göteborg" } }] };
      },
    });
    expect(await service.search("skola i Angered")).toHaveLength(1);
    expect(await service.search("Angered")).toHaveLength(1);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("q=Angered");
    expect(urls[0]).not.toContain("Ahmed");
    expect(await service.search("Buss")).toEqual([]);
  });
});
