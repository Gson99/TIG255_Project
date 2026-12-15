import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import sample from "./fixtures/mcf-skyddsrum-sample.json";
import { migrateState } from "../state/migrate";
import { defaultState } from "../state/defaultState";
import type { AppState, GroupMember } from "../types";
import { buildServerContext } from "./ai/context";
import {
  analyzeGroupShelters,
  groupPlaces,
  nearestText,
  placesKey,
  placesWithoutShelter,
  shelterAiContext,
  SHELTER_BRING_LIST,
} from "./groupShelters";
import type { FetchLike } from "./mcfShelters";
import { buildPrintData } from "./printData";
import {
  clearShelterSnapshot,
  ensureShelterSet,
  ensureShelterSetWithin,
  getShelterFailure,
  loadAreaShelters,
  loadGroupShelters,
  loadShelters,
  readShelterResponse,
} from "./shelterClient";
import { parseShelterGeoJson, SHELTER_ERROR_TEXT, type ShelterResponse } from "./shelterGeo";

const shelters = parseShelterGeoJson(sample).shelters;
const mcfSet: ShelterResponse = { source: "mcf", fetchedAt: "2026-12-14T10:00:00Z", shelters, note: null };

function member(id: string, name: string, places: GroupMember["places"]): GroupMember {
  return { id, name, places };
}

function stateWith(members: GroupMember[]): AppState {
  return { ...defaultState, profile: { ...defaultState.profile, members } };
}

// Anna at home in Guldheden (right next to a shelter), Bo at work in Skåne (no shelter in the sample).
const anna = member("m1", "Anna", [{ kind: "hem", description: "Guldheden", lat: 57.6899, lng: 11.9649 }]);
const bo = member("m2", "Bo", [
  { kind: "jobb", description: "Malmö", lat: 55.6, lng: 13.0 },
  { kind: "skola", description: "Fritext utan punkt" },
]);

afterEach(() => clearShelterSnapshot());

describe("groupPlaces och analyzeGroupShelters", () => {
  const state = stateWith([anna, bo]);
  it("tar bara platser som har en punkt på kartan", () => {
    expect(groupPlaces(state).map((p) => `${p.memberName}:${p.kind}`)).toEqual(["Anna:hem", "Bo:jobb"]);
  });
  it("hittar närmaste skyddsrum med avstånd och antal platser", () => {
    const infos = analyzeGroupShelters(groupPlaces(state), shelters);
    expect(infos[0].nearest?.shelter.id).toBe("111125-6");
    expect(infos[0].missing).toBe(false);
    expect(nearestText(infos[0])).toMatch(/^ungefär \d+ meter fågelvägen, 33 platser$/);
  });
  it("pekar ut plats utan skyddsrum inom radien", () => {
    const infos = analyzeGroupShelters(groupPlaces(state), shelters);
    expect(placesWithoutShelter(infos).map((i) => i.place.memberName)).toEqual(["Bo"]);
    expect(analyzeGroupShelters(groupPlaces(state), shelters, 100_000_000).every((i) => !i.missing)).toBe(true);
  });
  it("tomt skyddsrumsunderlag ger 'saknas' och tydlig text", () => {
    const infos = analyzeGroupShelters(groupPlaces(state), []);
    expect(infos.every((i) => i.missing && i.nearest === null)).toBe(true);
    expect(nearestText(infos[0])).toMatch(/Inget skyddsrum hittades/);
  });
});

describe("det som skickas till AI", () => {
  const infos = analyzeGroupShelters(groupPlaces(stateWith([anna, bo])), shelters);
  const json = JSON.stringify(shelterAiContext(infos, mcfSet));
  it("har avstånd, antal platser och källa", () => {
    expect(json).toContain("MCF, öppna data om skyddsrum");
    expect(json).toContain("fågelvägen");
    expect(json).toContain('"antal_platser":33');
    expect(json).toContain("inget_skyddsrum_inom_meter");
  });
  it("innehåller inga koordinater, ingen fastighetsbeteckning och inget skyddsrums-id", () => {
    for (const secret of ["57.6899", "11.9649", "57.689", "13.0", "Guldheden 10:1", "111125-6", '"lat"', '"lng"']) {
      expect(json, secret).not.toContain(secret);
    }
  });
});

describe("MCF:s förklaring om skyddsrum", () => {
  it("listan över vad man tar med står ordagrant i kunskapsbasen", () => {
    const md = fs.readFileSync(path.join(__dirname, "../../kunskapsbas/mcf-rad-hemberedskap.md"), "utf8").replace(/\*\*/g, "");
    expect(md).toContain(SHELTER_BRING_LIST);
  });
});

describe("väntan och fel i minnet", () => {
  const state = stateWith([anna]);
  afterEach(() => {
    clearShelterSnapshot();
    vi.restoreAllMocks();
  });
  it("chatten väntar högst en begränsad tid och markerar att data saknas", async () => {
    const never: FetchLike = () => new Promise(() => {});
    const r = await ensureShelterSetWithin(state, 20, never);
    expect(r).toEqual({ set: null, timedOut: true });
    const ctx = JSON.stringify(buildServerContext(state, "skydd-och-platser", { sheltersTimedOut: true }).map);
    expect(ctx).toContain("hann inte hämtas");
    expect(JSON.stringify(buildServerContext(state, "skydd-och-platser").map)).not.toContain("hann inte hämtas");
  });
  it("när MCF är nere sparas ett fel (inga påhittade skyddsrum), och ett nytt försök kan lyckas", async () => {
    const down: FetchLike = async () => {
      throw new Error("nere");
    };
    const key = placesKey(groupPlaces(state));
    expect(await ensureShelterSet(state, down)).toBeNull();
    expect(getShelterFailure(key)).toBe(SHELTER_ERROR_TEXT);
    const real = await ensureShelterSet(state, async () => ({ ok: true, status: 200, json: async () => mcfSet }));
    expect(real?.source).toBe("mcf");
    expect(getShelterFailure(key)).toBeNull();
  });
});

describe("laddning med reservvägar (utan nätverk)", () => {
  const bbox: [number, number, number, number] = [11.95, 57.69, 11.98, 57.71];
  const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
  const down: FetchLike = async () => {
    throw new Error("nere");
  };

  it("använder backend när den svarar med MCF-data", async () => {
    const urls: string[] = [];
    const r = await loadShelters(bbox, async (url) => (urls.push(url), ok(mcfSet)));
    expect(r.source).toBe("mcf");
    expect(urls).toEqual(["/api/shelters?bbox=11.95,57.69,11.98,57.71"]);
  });
  it("frågar MCF direkt om backend inte nås", async () => {
    const urls: string[] = [];
    const r = await loadShelters(bbox, async (url) => {
      urls.push(url);
      if (url.startsWith("/api")) throw new Error("ingen backend");
      return ok({ ...sample, links: [] });
    });
    expect(r.source).toBe("mcf");
    expect(r.shelters).toHaveLength(6);
    expect(urls[1]).toMatch(/^https:\/\/inspire\.mcf\.se\//);
  });
  it("frågar MCF direkt om backend svarar med fel (502)", async () => {
    const r = await loadShelters(bbox, async (url) => (url.startsWith("/api") ? { ok: false, status: 502, json: async () => ({}) } : ok({ ...sample, links: [] })));
    expect(r.source).toBe("mcf");
  });
  it("ger ett tydligt fel om allt är nere, aldrig påhittade skyddsrum", async () => {
    await expect(loadShelters(bbox, down)).rejects.toThrow(SHELTER_ERROR_TEXT);
  });
  it("ger fel hellre än ett halvt svar när ett av områdena inte kan hämtas", async () => {
    let n = 0;
    const flaky: FetchLike = async (url) => {
      if (url.startsWith("/api")) throw new Error("ingen backend");
      if (n++ === 0) return ok({ ...sample, links: [] });
      throw new Error("nere");
    };
    await expect(loadGroupShelters([{ lat: 57.7, lng: 11.95 }, { lat: 59.33, lng: 18.07 }], flaky)).rejects.toThrow(SHELTER_ERROR_TEXT);
  });
  it("kartans område hämtas en gång och återanvänds", async () => {
    clearShelterSnapshot();
    const urls: string[] = [];
    const f: FetchLike = async (url) => (urls.push(url), ok(mcfSet));
    expect((await loadAreaShelters(bbox, f)).shelters).toHaveLength(6);
    await loadAreaShelters(bbox, f);
    expect(urls).toHaveLength(1);
    clearShelterSnapshot();
  });
  it("inga platser ger null utan anrop", async () => {
    expect(await loadGroupShelters([], down)).toBeNull();
  });
  it("readShelterResponse avvisar fel form", () => {
    expect(readShelterResponse({ source: "x", shelters: [] })).toBeNull();
    expect(readShelterResponse({ source: "mcf", fetchedAt: "t", shelters: [{ id: 1 }] })).toBeNull();
    expect(readShelterResponse(mcfSet)?.shelters).toHaveLength(6);
  });
});

describe("kontext, utskrift och sparade data", () => {
  const state = stateWith([anna, bo]);
  it("hamta_karta: riktiga närmaste skyddsrum när de är hämtade, annars bara att data saknas", async () => {
    const before = JSON.stringify(buildServerContext(state, "skydd-och-platser").map);
    expect(before).toContain("Inga skyddsrum hämtade");
    expect(before).not.toMatch(/fiktiv|exempel/i);
    await ensureShelterSet(state, async () => ({ ok: true, status: 200, json: async () => mcfSet }));
    const after = JSON.stringify(buildServerContext(state, "skydd-och-platser").map);
    expect(after).toContain("MCF, öppna data om skyddsrum");
    expect(after).toContain("meter_fagelvagen");
    for (const secret of ["57.6899", "11.9649", "55.6", "Guldheden 10:1"]) expect(after).not.toContain(secret);
    expect(JSON.stringify(buildServerContext(state, "skydd-och-platser").profile)).not.toMatch(/57\.6899|11\.9649|"lat"/);
  });
  it("utskriften använder riktiga data när de finns, annars en tom lista", async () => {
    expect(buildPrintData(state).shelters).toEqual([]);
    expect(buildPrintData(state).shelterSource).toMatch(/^Inga skyddsrum hämtade/);
    await ensureShelterSet(state, async () => ({ ok: true, status: 200, json: async () => mcfSet }));
    const p = buildPrintData(state);
    expect(p.shelterSource).toMatch(/MCF, öppna data om skyddsrum/);
    expect(p.shelters[0].from).toBe("Anna, hem");
    expect(p.shelters[0].name).toContain("fastighet Guldheden 10:1");
  });
  it("punkter på kartan överlever sparning och inläsning", () => {
    const saved = JSON.parse(JSON.stringify({ ...state, version: 2 }));
    const loaded = migrateState(saved);
    expect(loaded.profile.members[0].places[0]).toEqual({ kind: "hem", description: "Guldheden", lat: 57.6899, lng: 11.9649 });
    expect(loaded.profile.members[1].places[1]).toEqual({ kind: "skola", description: "Fritext utan punkt" });
  });
  it("ogiltiga punkter i sparad data tas bort", () => {
    const bad = { ...state, version: 2, profile: { ...state.profile, members: [member("m", "X", [{ kind: "hem", description: "a", lat: "x" as unknown as number, lng: 1 }])] } };
    expect(migrateState(bad).profile.members[0].places[0]).toEqual({ kind: "hem", description: "a" });
  });
});
