import { loadBasePrompt, loadSkillText, type SkillName } from "./skills";
import { getKnowledge } from "./rag";
import type { Chunk } from "./rag/types";

export interface SystemBlock {
  type: "text";
  text: string;
}

/** JSON med sorterade nycklar, så att samma data alltid ger samma text. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value), null, 2) ?? "null";
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, sortKeys(v)]),
    );
  }
  return value;
}

// Fast text i block 1. Inga datum eller tider här: blocket måste vara byte-identiskt mellan anrop.
const VERKTYGSREGLER = `Så använder du verktygen
- Anropa sok_kunskap innan du ger faktabaserade råd. Kunskapsbasen nedan är samma underlag.
- Verktygen hamta_profil, hamta_karta och hamta_plan visar gruppens egna uppgifter. Märk dem [Din grupp].
- uppdatera_profil, uppdatera_plan och skapa_quest skickar ändringar till appen. Appen visar själv för användaren vad som sparas direkt och vad som ska godkännas. Hänvisa därför aldrig till knappar, godkännande eller vyer i appen. Säg bara kort vad du har noterat.
- Hittar sok_kunskap inget: säg att det inte står i ditt underlag.
- Påstå aldrig något om gruppen som inte står i profilen, till exempel husdjur, hiss, våning eller sjukdomar. Saknas uppgiften: fråga, eller säg att du inte vet.
- Siffror som appen har räknat ut (liter, dagar, kronor) återger du exakt. Avrunda dem inte.
- Svara på det användaren faktiskt frågar om, med hjälp av deras egna uppgifter.
- Säg aldrig att du har sparat, lagt till eller skapat något om du inte har anropat verktyget för det i samma svar. Fråga inte "Vill du att jag lägger till …?". Anropa verktyget direkt, så visar appen förslaget och användaren väljer.
- Fråga aldrig om sådant som redan står i profilen.
- Står "bor_ensam": true i profilen: skriv "du", inte "ni" eller "gruppen", och ge inga råd om barn eller om att fördela uppgifter.
- Mängder (vatten, mat, kontanter) räknas på "antal_personer", inte på antalet medlemmar. En medlem med "bor_i_hushallet": false bor på en annan plats.

Om kunskapsbasen
- Varje utdrag har källa, avsnitt och typ. "källtext" kommer från MCF:s sidor. "sammanfattning" betyder att det är en sammanfattning av en brittisk källa (Ready Together), inte ordagranna citat.
- MCF:s frågor-och-svar-listor lästes inte. Påstå inget om vad svaren där säger.`;

export function formatChunk(chunk: Chunk): string {
  const sida = chunk.path ? `, sida: ${chunk.path}` : "";
  return `[${chunk.source} | ${chunk.section} | ${chunk.kind} | läst ${chunk.readDate}${sida}]\n${chunk.text}`;
}

export function buildKnowledgeText(chunks: Chunk[]): string {
  return chunks.map(formatChunk).join("\n\n");
}

export interface BuildSystemOptions {
  skill: SkillName | null;
  profile: unknown;
  chunks?: Chunk[];
}

export function buildSystem({ skill, profile, chunks = getKnowledge().chunks }: BuildSystemOptions): SystemBlock[] {
  const block1 = [loadBasePrompt(), VERKTYGSREGLER, `# Kunskapsbas\n\n${buildKnowledgeText(chunks)}`].join("\n\n");

  const profilText =
    profile === null || profile === undefined ? "Ingen profil har skapats än." : stableStringify(profile);
  const block2 = [
    skill ? `# Aktiv skill\n\n${loadSkillText(skill)}` : "# Aktiv skill\n\nIngen särskild skill. Svara fritt utifrån systemprompten.",
    `# Gruppens profil (JSON)\n\n${profilText}`,
  ].join("\n\n");

  return [
    { type: "text", text: block1 },
    { type: "text", text: block2 },
  ];
}
