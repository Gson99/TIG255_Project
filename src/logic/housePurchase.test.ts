import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import { migrateState } from "../state/migrate";
import type { AppState } from "../types";
import { completePurchase, dropPurchase, houseStatus, inFullList, stockText, nextPurchase, plannedPurchases, planPurchase, purchaseText, purchaseWhy } from "./house";

function family(water: number | undefined, food: number | undefined, adults = 2, children = 1): AppState {
  return { ...defaultState, household: { ...defaultState.household, adults, children }, inventory: { water, food } };
}

describe("nästa inköp från huset", () => {
  it("väljer det som tar slut först", () => {
    expect(nextPurchase(family(27, 7))).toEqual({ supply: "water", goalDays: 4, amount: 9 });
    expect(nextPurchase(family(63, 2))).toEqual({ supply: "food", goalDays: 3, amount: 1 });
  });

  it("föreslår inget när något är ej ifyllt eller veckan är täckt", () => {
    expect(nextPurchase(family(undefined, 7))).toBeNull();
    expect(nextPurchase(family(27, undefined))).toBeNull();
    expect(nextPurchase(family(63, 7))).toBeNull();
  });

  it("ett köp ger exakt en dag till och tar bort steget, även med decimaler", () => {
    for (const adults of [1, 2, 5]) {
      for (let water = 0; water < adults * 21; water += 0.7) {
        const s = family(water, 7, adults, 0);
        const p = nextPurchase(s);
        if (!p) continue;
        const after = completePurchase(planPurchase(s, p), p);
        expect(houseStatus(after).waterDays).toBe(houseStatus(s).waterDays! + 1);
        expect(after.houseGoals).toEqual({});
      }
    }
  });

  it("mängden räknas om när förrådet eller hushållet ändras", () => {
    const s = family(27, 7);
    const planned = planPurchase(s, nextPurchase(s)!);
    expect(plannedPurchases({ ...planned, inventory: { water: 30, food: 7 } })[0].amount).toBe(6);
    expect(plannedPurchases({ ...planned, household: { ...planned.household, children: 2 } })[0].amount).toBe(21);
    expect(plannedPurchases({ ...planned, inventory: { water: 36, food: 7 } })).toEqual([]);
    expect(plannedPurchases(dropPurchase(planned, "water"))).toEqual([]);
  });

  it("texterna stämmer för ental, flertal och hela veckan", () => {
    expect(purchaseText({ supply: "water", goalDays: 4, amount: 9 })).toBe("9 liter vatten");
    expect(purchaseWhy({ supply: "water", goalDays: 4, amount: 9 })).toBe("Då räcker vattnet 4 dagar.");
    expect(purchaseText({ supply: "food", goalDays: 1, amount: 1 })).toBe("Mat för 1 dag");
    expect(purchaseWhy({ supply: "food", goalDays: 7, amount: 2 })).toBe("Då räcker maten hela veckan.");
  });

  it("sparad data: äldre data får inga steg och trasiga värden tas bort", () => {
    const { houseGoals: _unused, ...old } = defaultState;
    expect(migrateState(old).houseGoals).toEqual({});
    expect(migrateState({ ...defaultState, houseGoals: { water: 4, food: "två" } }).houseGoals).toEqual({ water: 4 });
    expect(migrateState({ ...defaultState, houseGoals: { water: 99 } }).houseGoals).toEqual({});
  });
});

describe("inköpslistans kvitto och förklaring", () => {
  it("kvittot har dags i ental", () => {
    expect(stockText("food", 1)).toBe("1 dags mat");
    expect(stockText("food", 3)).toBe("3 dagars mat");
    expect(stockText("water", 1)).toBe("1 liter vatten");
  });

  it("flyttal gör inte att köpet faller utanför listan", () => {
    for (const s of [family(54.7, 7), family(63, 6.7)]) expect(inFullList(s, [nextPurchase(s)!])).toBe(true);
    const lowered: AppState = { ...family(27, 7), targetOverrides: { water: { value: 35, source: "user" } } };
    expect(inFullList(lowered, [nextPurchase(lowered)!])).toBe(false);
  });
});
