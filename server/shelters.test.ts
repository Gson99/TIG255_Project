import { describe, expect, it } from "vitest";
import sample from "../src/logic/fixtures/mcf-skyddsrum-sample.json";
import type { FetchLike } from "../src/logic/mcfShelters";
import type { Bbox } from "../src/logic/shelterGeo";
import { createShelterService } from "./shelters";

const bbox: Bbox = [11.951, 57.691, 11.979, 57.709];
const lastPage = { ...sample, links: [] };

function counting(body: unknown = lastPage) {
  const calls: string[] = [];
  const fetchFn: FetchLike = async (url) => {
    calls.push(url);
    return { ok: true, status: 200, json: async () => body };
  };
  return { calls, fetchFn };
}

describe("createShelterService", () => {
  it("hämtar från MCF och märker svaret som mcf", async () => {
    const { fetchFn, calls } = counting();
    const r = await createShelterService({ fetchFn }).get(bbox);
    expect(r.source).toBe("mcf");
    expect(r.shelters).toHaveLength(6);
    expect(r.note).toBeNull();
    expect(calls[0]).toContain("bbox=11.95,57.69,11.98,57.71");
  });

  it("cachar i 24 timmar per avrundad ruta", async () => {
    const { fetchFn, calls } = counting();
    let t = 1_000_000;
    const svc = createShelterService({ fetchFn, now: () => t });
    await svc.get(bbox);
    await svc.get([11.952, 57.692, 11.978, 57.708]); // samma avrundade ruta
    expect(calls).toHaveLength(1);
    t += 23 * 3600 * 1000;
    await svc.get(bbox);
    expect(calls).toHaveLength(1);
    t += 2 * 3600 * 1000;
    await svc.get(bbox);
    expect(calls).toHaveLength(2);
  });

  it("samtidiga anrop delar på ett MCF-anrop", async () => {
    const { fetchFn, calls } = counting();
    const svc = createShelterService({ fetchFn });
    await Promise.all([svc.get(bbox), svc.get(bbox)]);
    expect(calls).toHaveLength(1);
  });

  it("ger tydligt märkt exempeldata när MCF inte svarar, och cachar inte felet", async () => {
    let fail = true;
    const { fetchFn } = counting();
    const svc = createShelterService({
      fetchFn: async (url, init) => {
        if (fail) throw new Error("nere");
        return fetchFn(url, init);
      },
    });
    const bad = await svc.get(bbox);
    expect(bad.source).toBe("exempel");
    expect(bad.note).toMatch(/exempeldata/i);
    expect(bad.shelters.every((s) => s.id.startsWith("exempel-"))).toBe(true);
    fail = false;
    expect((await svc.get(bbox)).source).toBe("mcf");
  });

  it("markerar avkortad lista", async () => {
    const { fetchFn } = counting(sample);
    const r = await createShelterService({ fetchFn, maxPages: 2 }).get(bbox);
    expect(r.source).toBe("mcf");
    expect(r.note).toMatch(/inte alla/);
  });
});
