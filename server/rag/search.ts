import type { Chunk, Hit, KnowledgeSearch } from "./types";

// Vanliga funktionsord (pronomen, hjälpverb, prepositioner, frågeord). Inte ämnesord som "mat" eller "el".
const STOPPORD = new Set([
  "och", "i", "att", "det", "som", "en", "ett", "är", "på", "av", "för", "med", "till", "den", "de",
  "om", "har", "vi", "jag", "du", "kan", "ska", "inte", "så", "men", "var", "hur", "vad", "när",
  "vid", "gör", "göra", "gjort", "oss", "går", "gå", "ni", "han", "hon", "man", "mig", "dig", "sig", "min", "mitt", "mina",
  "vår", "vårt", "våra", "din", "ditt", "dina", "sin", "sitt", "sina", "dem", "dom", "ut", "in", "upp", "ner",
  "från", "efter", "under", "över", "mot", "utan", "genom", "också", "även", "eller", "samt", "då", "där", "här",
  "vem", "vilka", "vilken", "vilket", "varför", "hela", "alla", "all", "allt", "något", "några", "bara", "mycket",
  "mer", "mest", "ska", "skulle", "vill", "vilja", "måste", "bör", "behöver", "finns", "fanns", "blir", "bli", "är",
  "var", "varit", "vara", "ha", "hade", "får", "få", "ta", "tar", "sätt", "ju", "nu", "bra", "lite", "längre", "länge",
  "hos", "per", "ens", "väl", "kunna", "kommer", "komma", "se", "ser",
]);

// Längsta ändelse först. Enkel stamning: minst 3 tecken kvar (2 för bestämd form -en/-et, så att "elen" blir "el").
const ÄNDELSER = ["arnas", "ernas", "ornas", "arna", "erna", "orna", "ande", "ende", "heten", "ens", "ets", "ar", "er", "or", "en", "et", "na", "as", "es", "a", "e", "s"];
const KORT_STAM_OK = new Set(["en", "et"]);

export function stem(word: string): string {
  for (const suffix of ÄNDELSER) {
    const minStam = KORT_STAM_OK.has(suffix) ? 2 : 3;
    if (word.length - suffix.length >= minStam && word.endsWith(suffix)) {
      return word.slice(0, -suffix.length);
    }
  }
  return word;
}

/** Gemener (å/ä/ö bevaras), orddelning på bokstäver och siffror, stoppord bort, enkel stamning. */
export function tokenize(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.filter((w) => !STOPPORD.has(w)).map(stem);
}

// Vardagsord som texterna uttrycker på ett annat sätt. Nycklar och värden är redan stamade.
// Expansionen sker bara på frågesidan, och synonymerna väger mindre än det ord användaren skrev.
const SYNONYMER: Record<string, string[]> = {
  el: ["ström", "strömavbrott"],
  elavbrott: ["strömavbrott"],
};
const SYNONYM_VIKT = 0.6;

const K1 = 1.5;
const B = 0.75;
const SECTION_WEIGHT = 5;
// Extra poäng när ett ord i frågan finns i avsnittets rubrik: den som frågar efter "mat" vill ha avsnittet Mat.
const SECTION_BONUS = 3;

export class Bm25Search implements KnowledgeSearch {
  private docs: { chunk: Chunk; tf: Map<string, number>; length: number; sectionTerms: Set<string> }[];
  private df = new Map<string, number>();
  private avgLength: number;

  constructor(chunks: Chunk[]) {
    this.docs = chunks.map((chunk) => {
      // Rubriken väger SECTION_WEIGHT gånger så mycket som brödtexten, så att t.ex. "Värme" slår
      // en text som bara nämner värme i förbifarten. Dokumentlängden räknas på verkliga ord.
      const sectionTokens = tokenize(chunk.section);
      const textTokens = tokenize(chunk.text);
      const tf = new Map<string, number>();
      for (const t of sectionTokens) tf.set(t, (tf.get(t) ?? 0) + SECTION_WEIGHT);
      for (const t of textTokens) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      return { chunk, tf, length: sectionTokens.length + textTokens.length, sectionTerms: new Set(sectionTokens) };
    });
    const total = this.docs.reduce((sum, d) => sum + d.length, 0);
    this.avgLength = this.docs.length ? total / this.docs.length : 0;
  }

  search(query: string, k: number): Hit[] {
    const own = [...new Set(tokenize(query))];
    const weights = new Map<string, number>(own.map((t) => [t, 1]));
    for (const t of own) {
      for (const syn of SYNONYMER[t] ?? []) if (!weights.has(syn)) weights.set(syn, SYNONYM_VIKT);
    }
    const terms = [...weights.keys()];
    const n = this.docs.length;
    const hits: Hit[] = [];
    for (const doc of this.docs) {
      let score = 0;
      for (const term of terms) {
        const f = doc.tf.get(term);
        if (!f) continue;
        const df = this.df.get(term) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        score += (weights.get(term) ?? 1) * (idf * f * (K1 + 1)) / (f + K1 * (1 - B + (B * doc.length) / this.avgLength));
      }
      if (score > 0) {
        for (const t of own) if (doc.sectionTerms.has(t)) score += SECTION_BONUS;
        hits.push({ chunk: doc.chunk, score });
      }
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, k);
  }
}
