// "Huset": how long the water and food at home last during a week without power.
// Pure arithmetic on MCF's figures, no AI. Always uses MCF's minimum, never the user's own target
// (targetOverrides), so that a lowered target cannot give a false sense of safety.
import { TARGETS } from "../config";
import type { AppState, HouseGoals } from "../types";
import { livesAlone } from "./solo";
import { getActiveTarget } from "./targets";

export const HOUSE_DAYS = TARGETS.water.days;
export const HEAT_QUEST_ID = "q-varme-filtar";
export const LIGHT_QUEST_ID = "q-energi-ladda";

export type HouseStatus = {
  /** Whole days (0–7). undefined = not filled in, which is not the same as 0. */
  waterDays: number | undefined;
  foodDays: number | undefined;
  /** The same without rounding or the cap at 7, so that a big or a partly filled store is described truthfully. */
  waterExact: number | undefined;
  foodExact: number | undefined;
  /** Days with both water and food. Not filled in counts as 0. */
  daysCovered: number;
  warm: boolean;
  light: boolean;
  solo: boolean;
};

export type HouseDay = {
  /** Whole days left when the day starts, at most 7. undefined = not filled in. */
  waterLeft: number | undefined;
  foodLeft: number | undefined;
  hasWater: boolean | undefined;
  hasFood: boolean | undefined;
  lines: { water: string; food: string; heat: string; light: string };
};

/** Absorbs floating point noise, e.g. 0.1 + 0.2. */
const EPSILON = 1e-9;

function litersPerDay(state: AppState): number {
  const people = Math.max(1, state.household.adults + state.household.children);
  return people * TARGETS.water.litersPerPersonPerDayMin;
}

function wholeDays(days: number): number {
  return Math.min(HOUSE_DAYS, Math.max(0, Math.floor(days + EPSILON)));
}

export function houseStatus(state: AppState): HouseStatus {
  const { water, food } = state.inventory;
  const waterExact = water === undefined ? undefined : water / litersPerDay(state);
  const waterDays = waterExact === undefined ? undefined : wholeDays(waterExact);
  const foodDays = food === undefined ? undefined : wholeDays(food);
  return {
    waterDays,
    foodDays,
    waterExact,
    foodExact: food,
    daysCovered: Math.min(waterDays ?? 0, foodDays ?? 0),
    warm: state.completedQuestIds.includes(HEAT_QUEST_ID),
    light: state.completedQuestIds.includes(LIGHT_QUEST_ID),
    solo: livesAlone(state),
  };
}

function dayCount(days: number): string {
  return `${days} ${days === 1 ? "dag" : "dagar"}`;
}

function supplyLine(exact: number | undefined, day: number, name: "Vatten" | "Mat"): string {
  const the = name === "Vatten" ? "Vattnet" : "Maten";
  if (exact === undefined) return `${name}: ej ifyllt.`;
  if (exact + EPSILON >= HOUSE_DAYS) return `${the} räcker hela veckan.`;
  const remaining = exact - (day - 1);
  const whole = Math.floor(remaining + EPSILON);
  if (whole >= 2) return `${the} räcker idag och ${dayCount(whole - 1)} till.`;
  if (whole === 1) return `${the} räcker idag, men inte längre.`;
  return remaining > EPSILON ? `${the} räcker inte för hela dagen.` : `${the} är slut.`;
}

/** Whole days left at the start of `day`, at most 7. A store bigger than a week is not emptied. */
function daysLeft(exact: number | undefined, day: number): number | undefined {
  if (exact === undefined) return undefined;
  return Math.min(HOUSE_DAYS, Math.max(0, Math.floor(exact + EPSILON) - (day - 1)));
}

/** The situation at the start of a day without power. Day 8 is what is left after the week. */
export function houseDay(status: HouseStatus, day: number): HouseDay {
  const waterLeft = daysLeft(status.waterExact, day);
  const foodLeft = daysLeft(status.foodExact, day);
  const who = status.solo ? "du" : "ni";
  return {
    waterLeft,
    foodLeft,
    hasWater: waterLeft === undefined ? undefined : waterLeft > 0,
    hasFood: foodLeft === undefined ? undefined : foodLeft > 0,
    lines: {
      water: supplyLine(status.waterExact, day, "Vatten"),
      food: supplyLine(status.foodExact, day, "Mat"),
      heat: status.warm
        ? `Filtar och varma kläder är framme, och ${who} har ett rum att ${status.solo ? "vara" : "samlas"} i.`
        : "Filtar, varma kläder och ett varmt rum är inte avbockat än.",
      light: status.light
        ? `Ficklampor och powerbank är kontrollerade, så ${who} har ljus och laddning framme.`
        : "Ficklampor och powerbank är inte avbockade än.",
    },
  };
}

function lasts(days: number): string {
  return days >= HOUSE_DAYS ? "hela veckan" : dayCount(days);
}

/** The big line while the power is on. No number of days until there is something to count. */
export function houseHeadline(status: HouseStatus): string {
  const { waterDays, foodDays, daysCovered } = status;
  if (waterDays === undefined && foodDays === undefined) return `Vad har ${status.solo ? "du" : "ni"} hemma?`;
  if (waterDays === undefined) return `Maten räcker ${lasts(foodDays!)}`;
  if (foodDays === undefined) return `Vattnet räcker ${lasts(waterDays)}`;
  return `${daysCovered} av ${HOUSE_DAYS} dagar`;
}

/** The calm sentence under the big line. Never claims that anyone is safe. */
export function coverageText(status: HouseStatus): string {
  const { waterDays, foodDays, daysCovered } = status;
  if (waterDays === undefined && foodDays === undefined) return "Fyll i vatten och mat här nedanför, så räknar huset.";
  if (waterDays === undefined) return "Fyll i vattnet för att se helheten.";
  if (foodDays === undefined) return "Fyll i maten för att se helheten.";
  return `Vattnet och maten räcker i ${daysCovered} av ${HOUSE_DAYS} dagar.`;
}

/** What lasted, shown after day 7. */
export function houseResult(status: HouseStatus): string {
  const { waterDays, foodDays, daysCovered } = status;
  if (waterDays === undefined && foodDays === undefined) return "Vatten och mat är inte ifyllda än.";
  if (waterDays === undefined) return `Maten räckte ${lasts(foodDays!)}.`;
  if (foodDays === undefined) return `Vattnet räckte ${lasts(waterDays)}.`;
  if (daysCovered === HOUSE_DAYS) return "Vattnet och maten räckte hela veckan.";
  return `Vattnet och maten räckte i ${daysCovered} av ${HOUSE_DAYS} dagar.`;
}

/** The app's own short task texts, since those in quests.json always say "ni". */
export function houseTaskText(questId: string, solo: boolean): string {
  if (questId === HEAT_QUEST_ID) {
    return `Ta fram filtar, sovsäckar och varma kläder. Bestäm vilket rum ${solo ? "du ska vara" : "ni ska samlas"} i om värmen försvinner.`;
  }
  return `Ladda powerbanks och se till att ficklampor fungerar och att ${solo ? "du" : "ni"} har extra batterier.`;
}

/** Rounded up to two decimals, so that the suggested amount is always enough. Never zero or negative. */
function amountUp(value: number): number {
  return Math.max(0.01, Math.ceil(value * 100 - 1e-6) / 100);
}

export type HouseSupply = keyof HouseGoals;

/** Something to buy so that the water or food lasts `goalDays` days. */
export type HousePurchase = { supply: HouseSupply; goalDays: number; /** Litres of water, or days of food. */ amount: number };

function amountFor(state: AppState, supply: HouseSupply, days: number): number {
  return supply === "water" ? days * litersPerDay(state) : days;
}

function purchaseFor(state: AppState, supply: HouseSupply, goalDays: number): HousePurchase {
  return { supply, goalDays, amount: amountUp(amountFor(state, supply, goalDays) - (state.inventory[supply] ?? 0)) };
}

/** What to buy for one more day, of whatever runs out first. null = not filled in, or enough for the week. */
export function nextPurchase(state: AppState): HousePurchase | null {
  const { waterDays, foodDays } = houseStatus(state);
  if (waterDays === undefined || foodDays === undefined) return null;
  if (waterDays < HOUSE_DAYS && waterDays <= foodDays) return purchaseFor(state, "water", waterDays + 1);
  return foodDays < HOUSE_DAYS ? purchaseFor(state, "food", foodDays + 1) : null;
}

/** The purchases picked from the house that are still needed. Reached goals disappear by themselves. */
export function plannedPurchases(state: AppState): HousePurchase[] {
  const status = houseStatus(state);
  return (["water", "food"] as const).flatMap((supply) => {
    const goal = state.houseGoals[supply];
    const days = supply === "water" ? status.waterDays : status.foodDays;
    return goal === undefined || days === undefined || days >= goal ? [] : [purchaseFor(state, supply, goal)];
  });
}

export function planPurchase(state: AppState, { supply, goalDays }: HousePurchase): AppState {
  return { ...state, houseGoals: { ...state.houseGoals, [supply]: goalDays } };
}

export function dropPurchase(state: AppState, supply: HouseSupply): AppState {
  const houseGoals = { ...state.houseGoals };
  delete houseGoals[supply];
  return { ...state, houseGoals };
}

/** "Jag har köpt det": the amount is added to the stock, so the house fills up. */
export function completePurchase(state: AppState, { supply, goalDays, amount }: HousePurchase): AppState {
  const sum = Math.round(((state.inventory[supply] ?? 0) + amount) * 100) / 100;
  // max: rounding must never leave the stock just short of the goal.
  const stock = Math.max(sum, amountFor(state, supply, goalDays));
  return dropPurchase({ ...state, inventory: { ...state.inventory, [supply]: stock } }, supply);
}

/** True if every purchase is part of the full list, which follows the user's own target and may be lowered. */
export function inFullList(state: AppState, purchases: HousePurchase[]): boolean {
  return purchases.every(({ supply, amount }) => {
    const need = (getActiveTarget(state, supply)?.value ?? 0) - (state.inventory[supply] ?? 0);
    // The amount is rounded up to two decimals, so it may be a hair above the need.
    return amount - need < 0.01;
  });
}

/** What is at home, e.g. "12 liter vatten" or "1 dags mat". */
export function stockText(supply: HouseSupply, amount: number): string {
  const n = amount.toLocaleString("sv-SE");
  return supply === "water" ? `${n} liter vatten` : `${n} ${amount === 1 ? "dags" : "dagars"} mat`;
}

export function purchaseText({ supply, amount }: HousePurchase): string {
  const n = amount.toLocaleString("sv-SE");
  return supply === "water" ? `${n} liter vatten` : `Mat för ${n} ${amount === 1 ? "dag" : "dagar"}`;
}

export function purchaseWhy({ supply, goalDays }: HousePurchase): string {
  return `Då räcker ${supply === "water" ? "vattnet" : "maten"} ${lasts(goalDays)}.`;
}

/** The one thing that would help most: what is not filled in, then what runs out first. */
export function houseNextStep(state: AppState): string {
  const status = houseStatus(state);
  const { waterDays, foodDays } = status;
  const who = status.solo ? "du" : "ni";

  if (waterDays === undefined) return `Fyll i hur mycket vatten ${who} har hemma, så visar huset hur länge det räcker.`;
  if (foodDays === undefined) return `Fyll i hur många dagar maten räcker, så visar huset helheten.`;

  const buy = nextPurchase(state);
  if (buy) {
    const n = buy.amount.toLocaleString("sv-SE");
    return buy.supply === "water"
      ? `Med ${n} liter till räcker vattnet en dag längre.`
      : `Med mat för ${n} ${buy.amount === 1 ? "dag" : "dagar"} till räcker maten en dag längre.`;
  }
  if (!status.warm) return `Nästa steg: ta fram filtar och varma kläder och välj ett rum att ${status.solo ? "vara" : "samlas"} i.`;
  if (!status.light) return "Nästa steg: ladda powerbank och kontrollera ficklampor och batterier.";
  return "Fint jobbat. Det huset räknar på är med: vatten, mat, värme och ljus. Annat, som mediciner och radio, syns inte här.";
}
