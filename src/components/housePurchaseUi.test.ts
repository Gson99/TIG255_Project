import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { STORAGE_KEY } from "../config";
import { nextPurchase, plannedPurchases } from "../logic/house";
import PreparednessPage from "../pages/PreparednessPage";
import { AiProvider } from "../state/AiContext";
import { AppearanceProvider } from "../state/AppearanceContext";
import { AppStateProvider } from "../state/AppStateContext";
import { defaultState } from "../state/defaultState";
import type { AppState, Household } from "../types";
import HouseSection from "./HouseSection";
import ShoppingList from "./ShoppingList";

function stubStorage(saved: AppState) {
  const values: Record<string, string> = { [STORAGE_KEY]: JSON.stringify(saved) };
  vi.stubGlobal("localStorage", { getItem: (key: string) => values[key] ?? null, setItem: () => {}, removeItem: () => {}, length: 0, key: () => null });
}

const clean = (html: string) => html.replace(/<!-- -->/g, "");

function state(household: Partial<Household> = {}, patch: Partial<AppState> = {}): AppState {
  return { ...defaultState, household: { ...defaultState.household, ...household }, ...patch };
}

/** Two adults and one child: 9 litres a day. */
function family(water: number | undefined, food: number | undefined, patch: Partial<AppState> = {}): AppState {
  return state({ adults: 2, children: 1 }, { inventory: { water, food }, ...patch });
}

function section(saved: AppState, props: { onOpenShoppingList?: () => void } = {}) {
  stubStorage(saved);
  return clean(renderToString(h(AppStateProvider, null, h(HouseSection, props))));
}

function list(saved: AppState) {
  stubStorage(saved);
  return clean(renderToString(h(AppStateProvider, null, h(ShoppingList))));
}

const ADD = "Lägg i inköpslistan";
const ADDED = "Ligger i inköpslistan.";
const OPEN = "Öppna inköpslistan";
const INCLUDED = "Det ingår i mängden i listan här nedanför.";
const open = { onOpenShoppingList: () => {} };

afterEach(() => vi.unstubAllGlobals());

describe("knappen under huset", () => {
  it.each([
    ["inget ifyllt", family(undefined, undefined)],
    ["bara vatten", family(9, undefined)],
    ["bara mat", family(undefined, 2)],
    ["vattnet 0, maten ej ifylld", family(0, undefined)],
    ["hela veckan täckt", family(63, 7)],
    ["mer än en vecka", family(500, 30)],
  ])("syns inte när %s", (_name, saved) => {
    const out = section(saved, open);
    for (const text of [ADD, ADDED, OPEN]) expect(out).not.toContain(text);
  });

  it.each([
    ["vatten saknas", family(27, 7)],
    ["mat saknas", family(63, 2)],
    ["båda är 0", family(0, 0)],
    ["strax under en vecka vatten", family(62.9, 7)],
    ["strax under en vecka mat", family(63, 6.9)],
  ])("syns när %s", (_name, saved) => {
    const out = section(saved, open);
    expect(out).toContain(ADD);
    expect(out).not.toContain(ADDED);
    expect(out).not.toContain(OPEN);
  });

  it.each([
    ["vatten", family(27, 7, { houseGoals: { water: 4 } })],
    ["mat", family(63, 2, { houseGoals: { food: 3 } })],
  ])("valt mål för %s: kvittot visas och knappen öppnar listan", (_name, saved) => {
    const out = section(saved, open);
    expect(out).toContain(ADDED);
    expect(out).toContain(OPEN);
    expect(out).not.toContain(ADD);
  });

  it("valt mål utan möjlighet att öppna listan: bara kvittot", () => {
    const out = section(family(27, 7, { houseGoals: { water: 4 } }));
    expect(out).toContain(ADDED);
    expect(out).not.toContain(ADD);
    expect(out).not.toContain(OPEN);
  });

  it("kvittot har en status-region redan före valet, så att den läses upp", () => {
    expect(section(family(27, 7))).toMatch(/<p role="status" class="sr-only"><\/p>/);
  });

  it.each([
    ["ett uppnått mål", family(27, 7, { houseGoals: { water: 3 } })],
    ["ett mål för det andra förrådet", family(27, 7, { houseGoals: { food: 7 } })],
  ])("%s räknas inte som valt", (_name, saved) => {
    expect(section(saved, open)).toContain(ADD);
  });
});

describe("Nästa inköp i inköpslistan", () => {
  it.each([
    ["inget valt", family(27, 2)],
    ["målet redan uppnått", family(36, 7, { houseGoals: { water: 4 } })],
    ["förrådet ej ifyllt", family(undefined, undefined, { houseGoals: { water: 4, food: 3 } })],
  ])("visas inte när %s", (_name, saved) => {
    const out = list(saved);
    expect(out).not.toContain("Nästa inköp");
    expect(out).not.toContain("Jag har köpt det");
  });

  it("vatten: mängd, förklaring, knappar och att det ingår i listan", () => {
    const out = list(family(27, 7, { houseGoals: { water: 4 } }));
    expect(out).toContain("Nästa inköp");
    expect(out).toContain("9 liter vatten");
    expect(out).toContain("Då räcker vattnet 4 dagar.");
    expect(out).toContain("Jag har köpt det");
    expect(out).toContain('aria-label="Ta bort 9 liter vatten från inköpslistan"');
    expect(out).toContain(INCLUDED);
    expect(out.indexOf("Nästa inköp")).toBeLessThan(out.indexOf("Räknat av appen"));
  });

  it("mat fungerar som vatten", () => {
    const out = list(family(63, 2, { houseGoals: { food: 3 } }));
    expect(out).toContain("Nästa inköp");
    expect(out).toContain("Mat för 1 dag<");
    expect(out).toContain("Då räcker maten 3 dagar.");
    expect(out).toContain('aria-label="Ta bort Mat för 1 dag från inköpslistan"');
    expect(out).toContain(INCLUDED);
  });

  it("båda samtidigt", () => {
    const out = list(family(27, 2, { houseGoals: { water: 4, food: 3 } }));
    expect(out).toContain("9 liter vatten");
    expect(out).toContain("Mat för 1 dag<");
    expect(out.match(/Jag har köpt det/g)).toHaveLength(2);
    expect(out).toContain(INCLUDED);
  });

  it.each([
    ["vatten", family(27, 7, { houseGoals: { water: 4 }, targetOverrides: { water: { value: 30, source: "user" } } })],
    ["mat", family(63, 2, { houseGoals: { food: 3 }, targetOverrides: { food: { value: 2, source: "user" } } })],
    ["ett av två", family(27, 2, { houseGoals: { water: 4, food: 3 }, targetOverrides: { food: { value: 2, source: "user" } } })],
  ])("sänkt eget mål för %s: köpet visas men inte att det ingår i listan", (_name, saved) => {
    const out = list(saved);
    expect(out).toContain("Nästa inköp");
    expect(out).toContain("Valt under huset på Översikt.");
    expect(out).not.toContain(INCLUDED);
  });

  it("sänkt mål som precis rymmer köpet: meningen visas", () => {
    const saved = family(27, 7, { houseGoals: { water: 4 }, targetOverrides: { water: { value: 36, source: "user" } } });
    expect(list(saved)).toContain(INCLUDED);
  });

  // With the default target the week's purchase is always part of the full list, also for amounts with decimals.
  it.each([
    ["vatten", "water" as const, family(54.7, 7)],
    ["mat", "food" as const, family(63, 6.7)],
  ])("standardmål och decimaler (%s): meningen visas", (_name, supply, base) => {
    const purchase = nextPurchase(base)!;
    const saved = { ...base, houseGoals: { [supply]: purchase.goalDays } };
    expect(plannedPurchases(saved)).toHaveLength(1);
    expect(list(saved)).toContain(INCLUDED);
  });

  it("visas på underfliken med analysen, med en rubrik som kan få fokus", () => {
    stubStorage(family(27, 7, { houseGoals: { water: 4 } }));
    const out = clean(
      renderToString(
        h(AppearanceProvider, null, h(AppStateProvider, null, h(AiProvider, null, h(PreparednessPage, { onOpenPrint: () => {}, initialTab: "analys" })))),
      ),
    );
    expect(out).toContain("Nästa inköp");
    expect(out).toMatch(/<h2 id="inkopslista-h" tabindex="-1"/);
  });
});
