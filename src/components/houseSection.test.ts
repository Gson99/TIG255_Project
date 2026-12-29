import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { STORAGE_KEY } from "../config";
import { APPEARANCE_STORAGE_KEY } from "../logic/appearance";
import PreparednessPage, { type SubTab } from "../pages/PreparednessPage";
import { AiProvider } from "../state/AiContext";
import { AppearanceProvider } from "../state/AppearanceContext";
import { AppStateProvider } from "../state/AppStateContext";
import { defaultState } from "../state/defaultState";
import type { AppState, Household } from "../types";
import HouseSection from "./HouseSection";
import InventoryField from "./InventoryField";

function stubStorage(saved: AppState | null, appearance: unknown = null) {
  const values: Record<string, string> = {};
  if (saved) values[STORAGE_KEY] = JSON.stringify(saved);
  if (appearance) values[APPEARANCE_STORAGE_KEY] = JSON.stringify(appearance);
  vi.stubGlobal("localStorage", { getItem: (key: string) => values[key] ?? null, setItem: () => {}, removeItem: () => {}, length: 0, key: () => null });
}

/** renderToString puts <!-- --> between text pieces; remove them so whole sentences can be matched. */
const clean = (html: string) => html.replace(/<!-- -->/g, "");

function state(household: Partial<Household> = {}, patch: Partial<AppState> = {}): AppState {
  return { ...defaultState, household: { ...defaultState.household, ...household }, ...patch };
}

function section(saved: AppState | null = null) {
  stubStorage(saved);
  return clean(renderToString(h(AppStateProvider, null, h(HouseSection))));
}

function page(saved: AppState | null, appearance: unknown = null, initialTab: SubTab = "oversikt") {
  stubStorage(saved, appearance);
  return clean(
    renderToString(h(AppearanceProvider, null, h(AppStateProvider, null, h(AiProvider, null, h(PreparednessPage, { onOpenPrint: () => {}, initialTab }))))),
  );
}

/** The description of the drawing that screen readers get. */
const drawing = (html: string) => /<svg[^>]*aria-label="([^"]*)"/.exec(html)![1];

/** The status shown on one of the four rows. */
const row = (html: string, label: string) => new RegExp(`>${label}</span><span[^>]*>([^<]*)</span>`).exec(html)?.[1];

const houseHeading = /<h2[^>]*>(Mitt|Vårt) hem<\/h2>/;
const profileHeading = /<h2[^>]*>(Kom igång|Vår profil)<\/h2>/;

afterEach(() => vi.unstubAllGlobals());

describe("huset på skärmen", () => {
  it("tomt läge: allt ej ifyllt och inte avbockat", () => {
    const out = section();
    expect(row(out, "Vatten")).toBe("ej ifyllt");
    expect(row(out, "Mat")).toBe("ej ifyllt");
    expect(row(out, "Värme")).toBe("inte avbockat");
    expect(row(out, "Ljus och laddning")).toBe("inte avbockat");
    expect(out).toContain("Fyll i vatten och mat här nedanför, så räknar huset.");
    expect(out).not.toContain("av 7 dagar");
    expect(out).toContain("Släck strömmen");
    expect(out).not.toContain("Tänd igen");
    expect(drawing(out)).toContain("Strömmen är på.");
    expect(drawing(out)).toContain("vattendunkar ej ifyllt och matkonserver ej ifyllt");
    expect(drawing(out)).toContain("Filtar: inte avbockat än. Ficklampa och powerbank: inte avbockat än.");
    // Två frågetecken i köket, ett för vatten och ett för mat.
    expect(out.match(/>\s*\?\s*<\/text>/g)).toHaveLength(2);
  });

  it("0 ifyllt visas som 0, inte som ej ifyllt", () => {
    const out = section(state({}, { inventory: { water: 0, food: 0 } }));
    expect(row(out, "Vatten")).toBe("0 av 7 dagar");
    expect(row(out, "Mat")).toBe("0 av 7 dagar");
    expect(out).toContain("Vattnet och maten räcker i 0 av 7 dagar.");
    expect(drawing(out)).toContain("0 av 7 vattendunkar och 0 av 7 matkonserver");
    expect(out).not.toContain("</text>");
  });

  it("ifyllt läge: dagar, avbockat och teckningen stämmer", () => {
    const out = section(state({}, { inventory: { water: 9, food: 5 }, completedQuestIds: ["q-varme-filtar", "q-energi-ladda"] }));
    expect(out).toMatch(/>3 av 7 dagar<\/p>/);
    expect(out).toContain("Vattnet och maten räcker i 3 av 7 dagar.");
    expect(row(out, "Vatten")).toBe("3 av 7 dagar");
    expect(row(out, "Mat")).toBe("5 av 7 dagar");
    expect(row(out, "Värme")).toBe("klart");
    expect(row(out, "Ljus och laddning")).toBe("klart");
    expect(drawing(out)).toContain("3 av 7 vattendunkar och 5 av 7 matkonserver");
    expect(drawing(out)).toContain("Filtar är framme. Ficklampa och powerbank är framme.");
  });

  it("stora förråd stannar på 7 och ett sänkt mål höjer inte siffran", () => {
    const full = section(state({}, { inventory: { water: 9999, food: 400 } }));
    expect(full).toMatch(/>7 av 7 dagar<\/p>/);
    const lowered = section(state({}, { inventory: { water: 6, food: 2 }, targetOverrides: { water: { value: 6, source: "user" }, food: { value: 2, source: "user" } } }));
    expect(lowered).toMatch(/>2 av 7 dagar<\/p>/);
  });

  it("ensam: en vuxen i teckningen och rubriken Mitt hem", () => {
    expect(drawing(section(state()))).toMatch(/1 vuxen, 0 barn\./);
    expect(page(state())).toMatch(/<h2[^>]*>Mitt hem<\/h2>/);
  });

  it("grupp: vattnet delas på alla och rubriken är Vårt hem", () => {
    const saved = state({ adults: 2, children: 1 }, { inventory: { water: 27, food: 7 } });
    const out = section(saved);
    expect(row(out, "Vatten")).toBe("3 av 7 dagar");
    expect(drawing(out)).toContain("2 vuxna, 1 barn.");
    expect(page(saved)).toMatch(/<h2[^>]*>Vårt hem<\/h2>/);
  });

  it("stort hushåll: högst fyra av varje ritas, resten visas som +N", () => {
    const out = section(state({ adults: 6, children: 5 }));
    expect(out).toMatch(/>\+3<\/text>/);
    expect(drawing(out)).toContain("6 vuxna, 5 barn.");
    expect(section(state({ adults: 4, children: 4 }))).not.toMatch(/>\+\d+<\/text>/);
  });

  it("husdjur syns bara när hushållet har husdjur", () => {
    expect(drawing(section(state({ pets: true })))).toContain("och husdjur");
    expect(drawing(section(state({ pets: false })))).not.toContain("husdjur");
  });

  it("lägenhet ritas bara när boendet är valt", () => {
    expect(drawing(section(state({ housingType: "lägenhet", housingKnown: true })))).toContain("Teckning av en lägenhet");
    // "lägenhet" är bara platshållare tills användaren har valt.
    expect(drawing(section(state({ housingType: "lägenhet", housingKnown: false })))).toContain("Teckning av ett hem");
    expect(drawing(section(state({ housingType: "villa", housingKnown: true })))).toContain("Teckning av ett hus");
    expect(drawing(section(state({ housingType: "radhus", housingKnown: true })))).toContain("Teckning av ett hus");
  });

  it("halvifyllt: ingen stor nolla, utan det som räcker", () => {
    const out = section(state({}, { inventory: { water: 9 } }));
    expect(out).toContain("Vattnet räcker 3 dagar");
    expect(out).toContain("Fyll i maten för att se helheten.");
    expect(out).not.toContain("0 av 7 dagar");
  });

  it("nästa steg står under siffran när allt är ifyllt", () => {
    expect(section(state({}, { inventory: { water: 9, food: 7 } }))).toContain("Med 3 liter till räcker vattnet en dag längre.");
  });

  it("förrådsfältet: ej ifyllt, och du eller ni", () => {
    const field = (saved: AppState | null) => {
      stubStorage(saved);
      return clean(renderToString(h(AppStateProvider, null, h(InventoryField, { targetId: "water" }))));
    };
    expect(field(null)).toContain("Ej ifyllt än");
    expect(field(null)).toContain("Hur mycket har du?");
    expect(field(state({}, { inventory: { water: 0 } }))).toContain("Du har 0 av 21 liter");
    expect(field(state({ adults: 2 }, { inventory: { water: 9 } }))).toContain("Ni har 9 av 42 liter");
  });

  it("inget på skärmen lovar säkerhet", () => {
    const full = state({}, { inventory: { water: 100, food: 30 }, completedQuestIds: ["q-varme-filtar", "q-energi-ladda"] });
    for (const out of [section(), section(full)]) expect(out).not.toMatch(/säker|trygg|skyddad|garant|ingen fara|klarar (er|dig|sig)|överlev/i);
  });
});

describe("huset på Översikt", () => {
  it("visas som standard, även utan sparat utseende", () => {
    expect(page(null)).toMatch(houseHeading);
    expect(page(null, { theme: "morkt" })).toMatch(houseHeading);
  });

  it("döljs helt med showHouse: false, resten av översikten finns kvar", () => {
    for (const saved of [null, state({}, { inventory: { water: 9 } })]) {
      const out = page(saved, { showHouse: false });
      expect(out).not.toMatch(houseHeading);
      expect(out).not.toContain("Släck strömmen");
      expect(out).not.toContain("<svg viewBox=\"0 0 360 260\"");
      expect(out).toMatch(profileHeading);
    }
  });

  it("finns bara på Översikt, inte på de andra underflikarna", () => {
    for (const tab of ["hushall", "analys", "uppdrag", "plan"] as const) expect(page(null, null, tab)).not.toContain("Släck strömmen");
  });

  it("ny användare: efter profilen (Kom igång)", () => {
    const out = page(null);
    expect(out.search(houseHeading)).toBeGreaterThan(out.search(profileHeading));
    expect(out.search(profileHeading)).toBeGreaterThan(-1);
    expect(out.match(/Släck strömmen/g)).toHaveLength(1);
  });

  it.each([
    ["förråd ifyllt (även 0)", state({}, { inventory: { water: 0 } })],
    ["boende valt", state({ housingKnown: true })],
    ["intervjun besvarad", state({}, { profile: { ...defaultState.profile, answered: ["vuxna"] } })],
  ])("med egna uppgifter, %s: före profilen", (_name, saved) => {
    const out = page(saved);
    expect(out.search(houseHeading)).toBeGreaterThan(-1);
    expect(out.search(houseHeading)).toBeLessThan(out.search(profileHeading));
    expect(out.match(/Släck strömmen/g)).toHaveLength(1);
  });
});
