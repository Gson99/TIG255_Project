// "Regler först, AI:n förfinar" (persona-test 2026-12-17). Svar som appen kan ge direkt, utan AI och utan väntan:
// en genomgång av läget, en inköpslista och fasta svar på de vanliga frågorna. Allt bygger på appens egna
// uträkningar (analysis.ts) och MCF-texterna i mcf-knowledge.json. Ren kod, inga anrop.
import { knowledgeById, sourceLabel } from "../data/knowledge";
import type { AppState } from "../types";
import type { AiSource } from "./ai/types";
import { topGaps } from "./analysis";
import { suggestNextStep } from "./nextStep";
import { getActiveTarget } from "./targets";
import { livesAlone } from "./solo";

export type QuickAnswer = { text: string; sources: AiSource[] };

function src(id: string): AiSource[] {
  const k = knowledgeById(id);
  return k ? [{ label: sourceLabel(k), url: k.sourceUrl }] : [];
}

function nf(n: number): string {
  return n.toLocaleString("sv-SE");
}

/** True when the user has told the app something (interview started, household or stock filled in). */
export function hasOwnData(state: AppState): boolean {
  return (
    state.profile.answered.length > 0 ||
    state.profile.interviewDone ||
    state.household.housingKnown ||
    Object.values(state.inventory).some((v) => v !== undefined)
  );
}

// ---------- Inköpslista ----------

export type ShoppingItem = {
  id: string;
  text: string;
  /** Short reason, e.g. "MCF: 3 liter per person och dygn". */
  why: string;
  source: string;
};

const has = (resources: string, ...words: string[]) => words.some((w) => resources.toLowerCase().includes(w));

/**
 * Concrete things to buy, from the gaps in water, food, cash and medicine plus MCF's checklist.
 * Equipment the user already wrote under "Utrustning" is left out.
 */
export function shoppingList(state: AppState): ShoppingItem[] {
  const items: ShoppingItem[] = [];
  const h = state.household;
  const res = state.profile.resources ?? "";
  const missing = (id: "water" | "food" | "cash" | "medicine") => {
    const t = getActiveTarget(state, id);
    if (!t) return null;
    const have = state.inventory[id] ?? 0;
    return t.value - have > 0 ? { need: t.value - have, goal: t.value } : null;
  };

  const water = missing("water");
  if (water) {
    const cans = Math.ceil(water.need / 10);
    items.push({
      id: "vatten",
      text: `Vatten: ${nf(water.need)} liter till, till exempel ${cans} ${cans === 1 ? "dunk" : "dunkar"} à 10 liter eller PET-flaskor`,
      why: `Målet är ${nf(water.goal)} liter för en vecka. Vatten är viktigast.`,
      source: "MCF · Vatten",
    });
  }
  const food = missing("food");
  if (food) {
    items.push({
      id: "mat",
      text: `Mat för ${nf(food.need)} ${food.need === 1 ? "dag" : "dagar"} till: konserver, torrvaror, knäckebröd${h.children > 0 ? ", barnmat" : ""}`,
      why: "Mat som inte behöver kyl eller frys och kan ätas direkt.",
      source: "MCF · Mat",
    });
  }
  const cash = missing("cash");
  if (cash) {
    items.push({
      id: "kontanter",
      text: `Kontanter: ${nf(cash.need)} kr till, gärna i olika valörer`,
      why: "Riksbanken (via MCF): 1 000 kr per vuxen räcker till en veckas inköp.",
      source: "MCF · Betalningar och kontanter",
    });
  }
  const medicine = missing("medicine");
  if (medicine && state.consent.sensitive) {
    items.push({
      id: "medicin",
      text: `Receptbelagd medicin för ${nf(medicine.need)} dagar till (prata med apoteket eller läkaren)`,
      why: "Socialstyrelsen (via MCF): ha medicin hemma för en månad.",
      source: "MCF · Medicin",
    });
  }
  if (!has(res, "radio")) {
    items.push({ id: "radio", text: "Radio som går på batteri, vev eller solceller", why: "P4 sänder viktig information vid kris.", source: "MCF · Betalningar och kontakter" });
  }
  if (!has(res, "ficklamp", "pannlamp")) {
    items.push({ id: "ficklampa", text: "Ficklampa och extra batterier", why: "Finns på MCF:s checklista.", source: "MCF · Grunder i hemberedskap" });
  }
  if (!has(res, "powerbank")) {
    items.push({ id: "powerbank", text: "Powerbank, laddad", why: "Så att mobilen fungerar vid strömavbrott.", source: "MCF · Grunder i hemberedskap" });
  }
  if (has(res, "elverk", "generator", "reservkraft")) {
    items.push({ id: "bransle", text: "Bränsle till reservelverket för en vecka, och provkör det", why: `Har ${livesAlone(state) ? "du" : "ni"} egen brunn behövs reservkraft eller annat sätt att få upp vatten utan el.`, source: "MCF · Vatten" });
  }
  if (/(^|[^\p{L}])(kor|kossor|kvigor|mjölkkor|boskap|får|hästar?|höns|grisar|getter|lantbruksdjur)([^\p{L}]|$)/iu.test(res)) {
    items.push({ id: "djur", text: "Vatten och foder till djuren för en vecka, och ett sätt att ge dem vatten utan el", why: "Djur behöver också vatten. Räkna behovet per djur.", source: "MCF · Vatten" });
  }
  if (!has(res, "stormkök", "campingkök", "gasolkök", "vedspis", "vedkamin")) {
    items.push({ id: "stormkok", text: "Stormkök eller campingkök med bränsle", why: "Laga mat utan el, helst utomhus.", source: "MCF · Mat" });
  }
  if (!has(res, "sovsäck", "filt", "kamin", "kakelugn", "vedeldning")) {
    items.push({ id: "filtar", text: "Filtar eller sovsäckar", why: "Bostaden blir snabbt kall utan el.", source: "MCF · Värme" });
  }
  if (h.children > 0) {
    items.push({ id: "barn", text: "Blöjor, våtservetter och barnens mediciner", why: "Står på MCF:s checklista för husapotek och hygien.", source: "MCF · Medicin" });
  }
  if (h.pets) {
    items.push({ id: "husdjur", text: "Mat och vatten till husdjuren för en vecka", why: "Husdjur behöver också vatten.", source: "MCF · Vatten" });
  }
  return items;
}

// ---------- Genomgång (det guiden säger direkt när den öppnas) ----------

/** A short status in plain Swedish: the three most important things now, and the next step. No AI. */
export function briefing(state: AppState): QuickAnswer {
  const people = state.household.adults + state.household.children;
  const gaps = topGaps(state, 3);
  const lines: string[] = [];
  if (!hasOwnData(state)) {
    lines.push(
      "Hej! Jag är guiden. Jag har inte fått veta något om er ännu, så det här är MCF:s viktigaste råd för alla:",
      "1. **Vatten:** minst 3 liter per person och dygn, för en vecka.",
      "2. **Mat** för en vecka som inte behöver kyl eller frys.",
      "3. **Vet var närmaste skyddsrum är**, där du bor och där du är på dagen. Kartan visar dem.",
      "",
      "Svara på några korta frågor under Min beredskap, så anpassar jag råden efter er.",
    );
    return { text: lines.join("\n"), sources: [...src("mcf-vatten"), ...src("mcf-mat"), ...src("mcf-skyddsrum")] };
  }
  lines.push(`Hej! Så här ser det ut för ${people === 1 ? "dig" : `er ${people}`} just nu.`);
  if (gaps.length === 0) {
    lines.push("", "Vatten, mat, kontanter och medicin räcker enligt MCF:s mål. Bra jobbat.");
  } else {
    lines.push("", "**Viktigast just nu:**");
    gaps.forEach((g, i) => lines.push(`${i + 1}. **${/[.?!]$/.test(g.title) ? g.title : `${g.title}.`}** ${g.action}`));
  }
  const step = suggestNextStep(state);
  if (step && step.kind !== "gap") lines.push("", `**Sedan:** ${step.title}. ${step.description}`);
  lines.push("", "Fråga mig vad du vill, eller tryck på en fråga nedan.");
  const sources = gaps.flatMap((g) => (g.sourceUrl ? [{ label: `MCF – ${g.sourceSection}`, url: g.sourceUrl }] : []));
  return { text: lines.join("\n"), sources };
}

// ---------- Fasta svar på förslagsfrågorna ----------

export type QuickQuestion = { id: string; text: string };

/** Suggested questions. Those first in the list fit the group's own situation. */
export function suggestedQuestions(state: AppState): QuickQuestion[] {
  const qs: QuickQuestion[] = [
    { id: "prioritera", text: "Vad ska jag göra först?" },
    { id: "inkop", text: "Vad ska jag köpa?" },
    { id: "hesa", text: "Vad betyder Hesa Fredrik?" },
    { id: "skyddsrum", text: "Vad gör jag vid flyglarm?" },
    { id: "saknar", text: "Vad saknar vi?" },
  ];
  if (state.profile.members.length > 0 || state.household.adults + state.household.children > 1) {
    qs.push({ id: "kvarter", text: "Hur hjälps vi åt med grannarna?" });
  }
  return qs;
}

const MATCHERS: [RegExp, string][] = [
  [/hesa|fredrik|signal|vma|tutan|sirenen/i, "hesa"],
  [/flyglarm|skyddsrum|bomb|skydda oss/i, "skyddsrum"],
  [/köpa|handla|inköp|skaffa/i, "inkop"],
  [/granne|grannar|förening|brf|kvarter|trappuppgång/i, "kvarter"],
  [/saknar|saknas|brist/i, "saknar"],
  [/först|prioriter|börja med|viktigast/i, "prioritera"],
];

/** A free-text question that matches a known topic gets the app's own answer at once (the AI still answers too). */
export function matchQuestion(text: string): string | null {
  return MATCHERS.find(([re]) => re.test(text))?.[1] ?? null;
}

/** The app's own answer to a suggested question, shown at once. The AI may add to it afterwards. */
export function quickAnswer(id: string, state: AppState): QuickAnswer | null {
  switch (id) {
    case "prioritera": {
      const step = suggestNextStep(state);
      if (!step) return { text: "Ni har klarat det viktigaste. Gå igenom planen och öva den tillsammans.", sources: [] };
      return { text: `**${step.title}**\n${step.description}\n\nVarför: ${step.why[0] ?? ""}`, sources: [{ label: step.source }] };
    }
    case "saknar": {
      const gaps = topGaps(state, 10);
      if (gaps.length === 0) return { text: "Enligt MCF:s mål saknas inget i vatten, mat, kontanter eller medicin.", sources: [] };
      return {
        text: ["Det här saknas enligt appens uträkning:", ...gaps.map((g) => `- **${g.title}:** ${g.description}`)].join("\n"),
        sources: gaps.flatMap((g) => (g.sourceUrl ? [{ label: `MCF – ${g.sourceSection}`, url: g.sourceUrl }] : [])),
      };
    }
    case "inkop": {
      const list = shoppingList(state);
      return {
        text: ["Inköpslista utifrån det ni har fyllt i:", ...list.map((i) => `- ${i.text}`), "", "Hela listan med kryssrutor finns under Min beredskap → Analys."].join("\n"),
        sources: [...src("mcf-grunder"), ...src("mcf-vatten"), ...src("mcf-mat")],
      };
    }
    case "hesa":
      return {
        text: [
          "Hesa Fredrik är utomhuslarmet. Det finns fyra signaler (MCF):",
          "- **Viktigt meddelande (VMA):** 7 sekunders signal, 14 sekunders paus, i 2 minuter. Gå inomhus, stäng fönster, dörrar och ventilation och lyssna på Sveriges Radio P4.",
          "- **Flyglarm:** korta signaler i 1 minut. Ta dig genast till närmaste skyddsrum eller annat skyddat utrymme.",
          "- **Beredskapslarm:** 30 sekunders signal, 15 sekunders paus, i 5 minuter. Gå in och lyssna på P4.",
          "- **Faran över:** en lång signal i 30 sekunder.",
          "",
          "Larmet provas kl. 15.00 första helgfria måndagen i mars, juni, september och december. Hör du dåligt: lyssna på P4 eller läs krisinformation.se. Ring 112 bara vid akut fara.",
        ].join("\n"),
        sources: src("mcf-hesa-fredrik"),
      };
    case "skyddsrum":
      return {
        text: [
          "**Vid flyglarm:** gå genast till närmaste skyddsrum eller annat skyddande utrymme, till exempel en källare, tunnel eller tunnelbanestation.",
          "- Du tillhör inget särskilt skyddsrum. Gå till det som är närmast där du är.",
          "- Är det fullt, gå till ett annat skyddat utrymme.",
          "- Ta med vatten, mat och mediciner. Husdjur får inte följa med in.",
          "",
          "Kartan i appen visar närmaste skyddsrum. Lägg in var var och en brukar vara på dagen (Min beredskap → Översikt → Redigera profil), så visas närmaste skyddsrum för varje plats.",
        ].join("\n"),
        sources: src("mcf-skyddsrum"),
      };
    case "kvarter":
      return {
        text: [
          "MCF:s förslag för grannar:",
          "- Prata om beredskap, till exempel på ett årsmöte eller en städdag.",
          "- Ta reda på vem som kan vad: körkort, vana av barn eller sjuka, el, vatten, matlagning.",
          "- Fundera på ett gemensamt förråd och gemensam matlagning utan el.",
          "- Tänk på dem som kan behöva extra stöd.",
          "",
          "Under Gemenskap kan ni fylla i vem som kan vad.",
        ].join("\n"),
        sources: src("mcf-grannsamarbete"),
      };
    default:
      return null;
  }
}
