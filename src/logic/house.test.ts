import { describe, expect, it } from "vitest";
import { quests } from "../data/quests";
import { defaultState } from "../state/defaultState";
import type { AppState } from "../types";
import {
  coverageText,
  HEAT_QUEST_ID,
  houseDay,
  houseHeadline,
  houseNextStep,
  houseResult,
  houseStatus,
  houseTaskText,
  LIGHT_QUEST_ID,
} from "./house";

function state(patch: Partial<AppState> = {}, adults = 1, children = 0): AppState {
  return { ...defaultState, household: { ...defaultState.household, adults, children }, ...patch };
}

const DONE = ["q-varme-filtar", "q-energi-ladda"];

/** Words that would promise that someone is safe. */
const PROMISE = /säker|trygg|skyddad|garant|ingen fara|klarar (er|dig|sig|ni|du)|överlev/i;

describe("huset", () => {
  it("skiljer på ej ifyllt och 0, även om inventeringen är avbockad", () => {
    const empty = houseStatus(state({ completedQuestIds: ["q-vatten-inventera", "q-mat-inventera"] }));
    expect(empty.waterDays).toBeUndefined();
    expect(empty.foodDays).toBeUndefined();
    expect(houseDay(empty, 1).hasWater).toBeUndefined();
    expect(houseDay(empty, 1).lines.water).toBe("Vatten: ej ifyllt.");
    expect(coverageText(empty)).toContain("Fyll i vatten och mat");

    const zero = houseStatus(state({ inventory: { water: 0, food: 0 } }));
    expect(zero.waterDays).toBe(0);
    expect(houseDay(zero, 1).hasFood).toBe(false);
    expect(coverageText(zero)).toBe("Vattnet och maten räcker i 0 av 7 dagar.");
  });

  it("räknar hela dagar, högst 7, för alla i hushållet", () => {
    expect(houseStatus(state({ inventory: { water: 500, food: 30 } }))).toMatchObject({ waterDays: 7, foodDays: 7, daysCovered: 7 });
    // 2 adults + 1 child = 9 liters a day
    expect(houseStatus(state({ inventory: { water: 26.9, food: 3.9 } }, 2, 1))).toMatchObject({ waterDays: 2, foodDays: 3, daysCovered: 2 });
    expect(houseStatus(state({ inventory: { water: 6 } }, 0, 0)).waterDays).toBe(2);
    expect(houseStatus(state({ inventory: { water: 9 } })).daysCovered).toBe(0);
  });

  it("ett sänkt mål påverkar inte räkningen", () => {
    const lowered = state({ inventory: { water: 6, food: 2 }, targetOverrides: { water: { value: 6, source: "user" }, food: { value: 2, source: "user" } } });
    expect(houseStatus(lowered)).toMatchObject({ waterDays: 2, foodDays: 2 });
  });

  it("förråden minskar dag för dag", () => {
    const status = houseStatus(state({ inventory: { water: 9, food: 5 } }));
    expect(houseDay(status, 1)).toMatchObject({ waterLeft: 3, foodLeft: 5, hasWater: true });
    expect(houseDay(status, 3).lines.water).toBe("Vattnet räcker idag, men inte längre.");
    expect(houseDay(status, 4)).toMatchObject({ waterLeft: 0, foodLeft: 2, hasWater: false, hasFood: true });
    expect(houseDay(status, 7)).toMatchObject({ waterLeft: 0, foodLeft: 0 });
  });

  it("nästa steg: ej ifyllt först, sedan det som tar slut först", () => {
    expect(houseNextStep(state())).toContain("Fyll i hur mycket vatten");
    expect(houseNextStep(state({ inventory: { water: 3 } }))).toContain("dagar maten räcker");
    expect(houseNextStep(state({ inventory: { water: 12, food: 7 } }, 2))).toBe("Med 6 liter till räcker vattnet en dag längre.");
    expect(houseNextStep(state({ inventory: { water: 100, food: 2 } }))).toBe("Med mat för 1 dag till räcker maten en dag längre.");
  });

  it("nästa steg räknar exakt med decimaler och delvis fylld dag", () => {
    expect(houseNextStep(state({ inventory: { water: 20.5, food: 7 } }, 2, 1))).toBe("Med 6,5 liter till räcker vattnet en dag längre.");
    expect(houseNextStep(state({ inventory: { water: 100, food: 2.5 } }))).toBe("Med mat för 0,5 dagar till räcker maten en dag längre.");
    expect(houseNextStep(state({ inventory: { water: 0.1 + 0.2, food: 7 } }))).toBe("Med 2,7 liter till räcker vattnet en dag längre.");
  });

  it("nästa steg efter vatten och mat är värme, ljus och sedan en positiv avslutning", () => {
    const full = { water: 21, food: 7 };
    expect(houseNextStep(state({ inventory: full }))).toContain("filtar");
    expect(houseNextStep(state({ inventory: full, completedQuestIds: ["q-varme-filtar"] }))).toContain("powerbank");
    expect(houseNextStep(state({ inventory: full, completedQuestIds: DONE }))).toContain("Fint jobbat");
  });

  it("säger du till den som bor ensam, annars ni", () => {
    expect(houseNextStep(state())).toContain("vatten du har");
    expect(houseNextStep(state({}, 2))).toContain("vatten ni har");
    const warm = { completedQuestIds: DONE };
    expect(houseDay(houseStatus(state(warm)), 1).lines.heat).toContain("du har");
    expect(houseDay(houseStatus(state(warm, 2)), 1).lines.heat).toContain("ni har");
  });
});

// ---------- Gränsfall och egenskaper ----------

/** The amount in "Med X liter till …" / "Med mat för X dagar till …" (sv-SE formatting). */
function suggestedAmount(text: string): number {
  const match = /^Med (?:mat för )?([\d\s]+(?:,\d+)?) (?:liter|dag|dagar) till /.exec(text);
  if (!match) throw new Error(`Inget tillskott i texten: ${text}`);
  return Number(match[1].replace(/\s/g, "").replace(",", "."));
}

/** Every household from 1 to 8 people, as adults + children. */
const HOUSEHOLDS = [[1, 0], [2, 0], [1, 1], [2, 1], [2, 2], [3, 2], [4, 3], [5, 3]] as const;

/** Amounts in steps of 0.1 and 0.01, float sums and pseudo-random three-decimal values (fixed seed). */
function amounts(max: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= max * 10; i++) out.push(i / 10, i * 0.1);
  for (let i = 0; i <= 300; i++) out.push(i / 100);
  let seed = 7;
  for (let i = 0; i < 500; i++) {
    seed = (seed * 48271) % 2147483647;
    out.push(Math.round((seed / 2147483647) * max * 1000) / 1000);
  }
  return out;
}

describe("huset: gränsfall", () => {
  it("vattendagarna byter exakt vid jämna dygnsbehov och stannar på 7", () => {
    for (const [adults, children] of HOUSEHOLDS) {
      const perDay = (adults + children) * 3;
      for (let k = 1; k <= 7; k++) {
        const days = (water: number) => houseStatus(state({ inventory: { water } }, adults, children)).waterDays;
        expect(days(k * perDay)).toBe(k);
        expect(days(k * perDay - 0.01)).toBe(k - 1);
      }
      expect(houseStatus(state({ inventory: { water: 8 * perDay, food: 1000 } }, adults, children))).toMatchObject({ waterDays: 7, foodDays: 7 });
    }
  });

  it("flyttalsbrus tar inte bort en hel dag", () => {
    const water = 0.1 * 3 * 30; // 9.000000000000002
    expect(houseStatus(state({ inventory: { water } })).waterDays).toBe(3);
    expect(houseStatus(state({ inventory: { water: 9 - 1e-12, food: 3 - 1e-12 } }))).toMatchObject({ waterDays: 3, foodDays: 3 });
  });

  it("ett ifyllt värde och ett ej ifyllt blandas inte ihop", () => {
    const onlyFood = houseStatus(state({ inventory: { food: 4 } }));
    expect(onlyFood).toMatchObject({ waterDays: undefined, foodDays: 4, daysCovered: 0 });
    expect(coverageText(onlyFood)).toBe("Fyll i vattnet för att se helheten.");
    expect(houseDay(onlyFood, 1)).toMatchObject({ hasWater: undefined, hasFood: true });

    const zeroWater = houseStatus(state({ inventory: { water: 0 } }));
    expect(zeroWater).toMatchObject({ waterDays: 0, foodDays: undefined });
    expect(coverageText(zeroWater)).toBe("Fyll i maten för att se helheten.");
    expect(houseDay(zeroWater, 1).lines.water).toBe("Vattnet är slut.");
    expect(houseDay(zeroWater, 1).lines.food).toBe("Mat: ej ifyllt.");
  });

  it("dagraderna använder ental och flertal rätt", () => {
    const status = houseStatus(state({ inventory: { water: 18, food: 3 } }));
    expect(houseDay(status, 1).lines.water).toBe("Vattnet räcker idag och 5 dagar till.");
    expect(houseDay(status, 1).lines.food).toBe("Maten räcker idag och 2 dagar till.");
    expect(houseDay(status, 2).lines.food).toBe("Maten räcker idag och 1 dag till.");
    expect(houseDay(status, 6).lines.water).toBe("Vattnet räcker idag, men inte längre.");
  });

  it("vattentillskottet i nästa steg ger exakt en dag till, för många kombinationer", () => {
    const failures: string[] = [];
    let checked = 0;
    for (const [adults, children] of HOUSEHOLDS) {
      const perDay = (adults + children) * 3;
      for (const water of amounts(7 * perDay)) {
        const before = state({ inventory: { water, food: 7 } }, adults, children);
        const days = houseStatus(before).waterDays!;
        if (days >= 7) continue;
        const add = suggestedAmount(houseNextStep(before));
        const after = houseStatus(state({ inventory: { water: water + add, food: 7 } }, adults, children)).waterDays;
        checked++;
        if (add <= 0 || after !== days + 1) failures.push(`${adults}+${children}, ${water} l + ${add} l: ${days} -> ${after}`);
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect(failures.slice(0, 10)).toEqual([]);
  });

  it("mattillskottet i nästa steg ger exakt en dag till, för många kombinationer", () => {
    const failures: string[] = [];
    let checked = 0;
    for (const food of amounts(7)) {
      const before = state({ inventory: { water: 1000, food } });
      const days = houseStatus(before).foodDays!;
      if (days >= 7) continue;
      const add = suggestedAmount(houseNextStep(before));
      const after = houseStatus(state({ inventory: { water: 1000, food: food + add } })).foodDays;
      checked++;
      if (add <= 0 || after !== days + 1) failures.push(`${food} + ${add}: ${days} -> ${after}`);
    }
    expect(checked).toBeGreaterThan(500);
    expect(failures.slice(0, 10)).toEqual([]);
  });

  it("nästa steg väljer det som tar slut först, och vatten vid lika", () => {
    expect(houseNextStep(state({ inventory: { water: 6, food: 2 } }))).toContain("liter till");
    expect(houseNextStep(state({ inventory: { water: 9, food: 2 } }))).toContain("Med mat för");
    expect(houseNextStep(state({ inventory: { water: 21, food: 6 } }))).toContain("Med mat för");
    expect(houseNextStep(state({ inventory: { water: 18, food: 30 } }))).toBe("Med 3 liter till räcker vattnet en dag längre.");
  });

  it("ett sänkt mål påverkar inte heller nästa steg eller texten", () => {
    const inventory = { water: 6, food: 2 };
    const lowered = state({ inventory, targetOverrides: { water: { value: 1, source: "user" }, food: { value: 1, source: "ai" } } });
    expect(houseNextStep(lowered)).toBe(houseNextStep(state({ inventory })));
    expect(coverageText(houseStatus(lowered))).toBe("Vattnet och maten räcker i 2 av 7 dagar.");
  });

  it("uppdragen för värme och ljus finns bland uppdragen", () => {
    for (const id of [HEAT_QUEST_ID, LIGHT_QUEST_ID]) expect(quests.map((q) => q.id)).toContain(id);
  });

  it("texterna lovar aldrig säkerhet", () => {
    const texts: string[] = [];
    for (const water of [undefined, 0, 3, 21, 500]) {
      for (const food of [undefined, 0, 1, 7, 30]) {
        for (const completedQuestIds of [[], [HEAT_QUEST_ID], [LIGHT_QUEST_ID], DONE]) {
          for (const adults of [1, 3]) {
            const s = state({ inventory: { water, food }, completedQuestIds }, adults);
            const status = houseStatus(s);
            texts.push(coverageText(status), houseNextStep(s), houseHeadline(status), houseResult(status));
            texts.push(houseTaskText(HEAT_QUEST_ID, status.solo), houseTaskText(LIGHT_QUEST_ID, status.solo));
            for (let day = 1; day <= 8; day++) texts.push(...Object.values(houseDay(status, day).lines));
          }
        }
      }
    }
    expect(texts.filter((t) => PROMISE.test(t))).toEqual([]);
  });
});

describe("huset: rättelser", () => {
  const status = (inventory: AppState["inventory"], adults = 1) => houseStatus(state({ inventory }, adults));

  it("ingen dagsiffra av 7 förrän både vatten och mat är ifyllda", () => {
    expect(houseHeadline(status({}))).toBe("Vad har du hemma?");
    expect(houseHeadline(status({}, 2))).toBe("Vad har ni hemma?");
    expect(houseHeadline(status({ water: 9 }))).toBe("Vattnet räcker 3 dagar");
    expect(houseHeadline(status({ food: 1 }))).toBe("Maten räcker 1 dag");
    expect(houseHeadline(status({ water: 0 }))).toBe("Vattnet räcker 0 dagar");
    expect(houseHeadline(status({ water: 0, food: 0 }))).toBe("0 av 7 dagar");
    expect(houseResult(status({ water: 9 }))).toBe("Vattnet räckte 3 dagar.");
    expect(houseResult(status({ food: 30 }))).toBe("Maten räckte hela veckan.");
  });

  it("ett förråd för mer än en vecka töms inte och kallas inte sista dagen", () => {
    const big = status({ water: 500, food: 10 });
    for (let day = 1; day <= 7; day++) {
      expect(houseDay(big, day).lines.water).toBe("Vattnet räcker hela veckan.");
      expect(houseDay(big, day).lines.food).toBe("Maten räcker hela veckan.");
    }
    expect(houseDay(big, 7)).toMatchObject({ waterLeft: 7, foodLeft: 4 });
    expect(houseDay(big, 8)).toMatchObject({ waterLeft: 7, foodLeft: 3 });
  });

  it("slut när inget finns kvar, inte hela dagen bara när en rest finns", () => {
    const s = status({ water: 7.5, food: 2 });
    expect(houseDay(s, 3).lines.water).toBe("Vattnet räcker inte för hela dagen.");
    expect(houseDay(s, 4).lines.water).toBe("Vattnet är slut.");
    expect(houseDay(s, 3).lines.food).toBe("Maten är slut.");
  });

  it("efter dag 7 vid precis en vecka: inget kvar, men det räckte hela veckan", () => {
    const week = status({ water: 21, food: 7 });
    expect(houseDay(week, 8)).toMatchObject({ waterLeft: 0, foodLeft: 0 });
    expect(houseResult(week)).toBe("Vattnet och maten räckte hela veckan.");
  });

  it("värme och ljus säger du till den som bor ensam", () => {
    for (const id of [HEAT_QUEST_ID, LIGHT_QUEST_ID]) {
      expect(houseTaskText(id, true)).toMatch(/\bdu\b/);
      expect(houseTaskText(id, true)).not.toMatch(/\bni\b/);
      expect(houseTaskText(id, false)).toMatch(/\bni\b/);
    }
  });

  it("tillskottet blir aldrig noll eller negativt", () => {
    const text = houseNextStep(state({ inventory: { water: 2.999999995, food: 7 } }));
    expect(suggestedAmount(text)).toBeGreaterThan(0);
  });
});
