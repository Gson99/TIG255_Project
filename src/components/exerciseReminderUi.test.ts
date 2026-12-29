import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { STORAGE_KEY } from "../config";
import { AiProvider } from "../state/AiContext";
import { AppStateProvider } from "../state/AppStateContext";
import { defaultState } from "../state/defaultState";
import type { AppState, ExerciseState } from "../types";
import ExerciseSection from "./ExerciseSection";
import HouseSection from "./HouseSection";
import QuestCard from "./QuestCard";
import { individualQuests } from "../data/quests";
import PlanExercise from "./PlanExercise";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 29, 12, 0));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function render(component: Parameters<typeof h>[0], exercise: Partial<ExerciseState> = {}, inventory: AppState["inventory"] = { water: 9, food: 3 }) {
  const saved: AppState = { ...defaultState, inventory, exercise: { ...defaultState.exercise, ...exercise } };
  const values: Record<string, string> = { [STORAGE_KEY]: JSON.stringify(saved) };
  vi.stubGlobal("localStorage", { getItem: (k: string) => values[k] ?? null, setItem: () => {}, removeItem: () => {}, length: 0, key: () => null });
  return renderToString(h(AppStateProvider, null, h(AiProvider, null, h(component)))).replace(/<!-- -->/g, "");
}

describe("påminnelsen i huset", () => {
  it("dags: lampan, kortet och aria-texten", () => {
    const out = render(HouseSection);
    expect(out).toContain("lamp-blink");
    expect(out).toContain("Taklampan påminner om att det är dags för en kort övning.");
    expect(out).toContain("Lampan påminner. Dags för en kort övning?");
    expect(out).toContain("Gör en kort övning");
    expect(out).toContain("Påminn om en vecka");
    expect(out).not.toContain("<select");
    expect(out).toContain("Släck strömmen");
  });

  it("inte dags: bara en diskret rad om senaste övning", () => {
    const out = render(HouseSection, { lastDone: "2026-12-08" });
    expect(out).toContain("Du övade för 3 veckor sedan.");
    expect(out).not.toContain("lamp-blink");
    expect(out).not.toContain("Gör en kort övning");
  });

  it("hushåll utan uppgifter möts inte av någon påminnelse", () => {
    const out = render(HouseSection, {}, {});
    expect(out).not.toContain("lamp-blink");
    expect(out).not.toContain("övning");
  });

  it("passerad plan: en lugn fråga i stället för blinkning", () => {
    const out = render(HouseSection, { planned: { activity: "middag", at: "2026-12-28T18:00" } });
    expect(out).toContain("Blev övningen ”Middag utan el” av?");
    expect(out).not.toContain("lamp-blink");
  });
});

describe("Planera en övning", () => {
  it("formulär med nästa fredag och inställningen för hur ofta", () => {
    const out = render(PlanExercise);
    expect(out).toContain('value="2027-01-08"');
    expect(out).toContain('max="2028-12-29"');
    expect(out).toContain('value="18:00"');
    expect(out).toContain("En fil laddas ner. Öppna den för att spara övningen i kalendern.");
    expect(out).toContain("Skapa fil till kalendern");
    expect(out).not.toContain("kalenderfil");
    expect(out).toContain("Lampan i huset påminner när du öppnar appen.");
    expect(out).toContain("Påminn om att öva");
  });

  it("planerad övning visas med datum", () => {
    const out = render(PlanExercise, { planned: { activity: "ficklampa", at: "2027-01-01T18:00" } });
    expect(out).toContain("Hitta ficklampan i mörkret");
    expect(out).toContain("fredag 1 januari 2027 kl. 18.00");
    expect(out).toContain("Ta bort planen");
  });

  it("planerad övning syns som en rad vid huset", () => {
    const out = render(HouseSection, { planned: { activity: "ficklampa", at: "2027-01-08T18:00" } });
    expect(out).toContain("Planerad övning: Hitta ficklampan i mörkret, fredag 8 januari 2027 kl. 18.00.");
    expect(out).not.toContain("lamp-blink");
  });

  it("uppdraget om matlagning utan el har Näras varning, övriga inte", () => {
    const card = (id: string) => render(() => h(QuestCard, { quest: individualQuests.find((q) => q.id === id)! }));
    expect(card("q-mat-utan-el")).toContain("Tillägg från Nära:");
    expect(card("q-mat-utan-el")).toContain("Använd aldrig grill inomhus");
    expect(card("q-mat-utan-el")).toContain("helst utomhus");
    expect(card("q-radio")).not.toContain("kolmonoxid");
  });

  it("Öva en kris finns kvar", () => {
    expect(render(ExerciseSection)).toContain("Välj scenario");
  });
});
