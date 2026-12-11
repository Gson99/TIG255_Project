// Typed access to quests.json.
import raw from "./quests.json";
import type { Category, Quest } from "../types";

export const quests = raw as Quest[];

export const individualQuests = quests.filter((q) => q.scope === "individual");
export const collectiveQuests = quests.filter((q) => q.scope === "collective");

/** Display order of household categories. */
export const CATEGORIES: Category[] = [
  "Vatten",
  "Mat",
  "Värme",
  "Energi",
  "Kommunikation",
  "Hälsa och hygien",
  "Ekonomi",
  "Kunskap och planering",
];
