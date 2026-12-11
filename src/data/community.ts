// Typed access to community.json and competencies.json.
import rawCommunity from "./community.json";
import rawCompetencies from "./competencies.json";
import type { CommunityData, Competency, ResourceType } from "../types";

export const community = rawCommunity as CommunityData;
export const competencies = rawCompetencies as Competency[];

export const RESOURCE_TYPES: { id: ResourceType; label: string }[] = [
  { id: "matlagning", label: "Matlagning" },
  { id: "värme", label: "Värme" },
  { id: "energi", label: "Energi" },
  { id: "vatten", label: "Vatten" },
  { id: "kommunikation", label: "Kommunikation" },
  { id: "sjukvård", label: "Sjukvård" },
  { id: "verktyg", label: "Verktyg" },
  { id: "övrigt", label: "Övrigt" },
];

export function locationName(id: string): string {
  return community.locations.find((l) => l.id === id)?.name ?? "Okänd plats";
}
