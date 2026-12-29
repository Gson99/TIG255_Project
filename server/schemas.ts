import type { JsonSchema } from "./validate";

const text = (description?: string): JsonSchema => ({ type: "string", ...(description ? { description } : {}) });
const list = (items: JsonSchema): JsonSchema => ({ type: "array", items });
const textList = (): JsonSchema => list(text());

/** Alla fält är obligatoriska och objekt har additionalProperties: false (krav för strict/strukturerad utdata). */
function obj(properties: Record<string, JsonSchema>): JsonSchema {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}

const KALLA: JsonSchema = { type: "string", enum: ["MCF", "Ready Together", "AI-förslag"] };
const JA_NEJ: JsonSchema = { type: "string", enum: ["ja", "nej", "vet ej"] };

// Följer toAiProfile (src/logic/profile.ts). Där utelämnas känsliga fält utan samtycke; i schemat är de alltid med
// men tomma (text) när samtycke saknas eller uppgiften är okänd. Inga null-värden behövs.
export const profilSchema = obj({
  samtycke_kanslig_information: { type: "boolean", description: "Samma värde som i den profil som skickades med." },
  hushall: obj({
    antal_personer: { type: "integer" },
    antal_vuxna: { type: "integer" },
    antal_barn: { type: "integer" },
    receptbelagd_medicin: text("ja eller nej. Bara om samtycke_kanslig_information är true. Annars tom."),
    medicin_notering: text("Bara om samtycke_kanslig_information är true i profilen. Annars tom."),
  }),
  medlemmar: list(
    obj({
      namn: text(),
      alder: text("Ålder eller grupp, till exempel 35 eller barn. Tom om okänt."),
      bor_i_hushallet: { type: "boolean", description: "false om personen hör till gruppen men bor på en annan plats." },
      sarskilda_behov: text("Bara om samtycke_kanslig_information är true. Tom om inga eller okänt."),
      vanliga_platser: list(
        obj({
          typ: { type: "string", enum: ["hem", "jobb", "skola", "annat"] },
          beskrivning: text(),
        }),
      ),
      kan: list(text("Kunskap. Bara för den som valt att dela. Annars tom lista.")),
      har: list(text("Sak som personen har. Bara för den som valt att dela. Annars tom lista.")),
    }),
  ),
  husdjur: textList(),
  bostad: obj({ typ: text(), vaning: text(), kallare: JA_NEJ, egen_brunn: JA_NEJ }),
  resurser: obj({ mat: text(), vatten: text(), utrustning: text(), kontanter: text(), medicin: text("Bara om samtycke_kanslig_information är true. Annars tom.") }),
  befintliga_planer: text(),
  saknas: list(text("Uppgift som användaren inte har angett.")),
  bor_ensam: { type: "boolean" },
});

export const analysSchema = obj({
  sammanfattning: text(),
  berakningar: list(obj({ beskrivning: text(), utrakning: text("Uträkning steg för steg, enkla tal.") })),
  brister: list(
    obj({
      id: text("Kort id, till exempel vatten-1."),
      rubrik: text(),
      beskrivning: text(),
      prioritet: { type: "integer", description: "1 = viktigast." },
      kalla: KALLA,
      kalla_avsnitt: text("Avsnitt i kunskapsbasen, till exempel Vatten. Tom om AI-förslag."),
      atgard: text(),
    }),
  ),
});

export const planSchema = obj({
  skydd_vid_flyglarm: text(),
  jag_ar_okej: obj({ sa_gor_vi: text(), om_natet_ar_nere: text() }),
  kontaktschema: list(obj({ vem: text(), kontaktar: text(), nar: text() })),
  motesplats: text(),
  reservmotesplats: text(),
  om_motesplats_ej_nas: text(),
  ansvar: list(obj({ person: text(), uppgift: text() })),
  viktiga_papper: text(),
  luckor: textList(),
  forslag: textList(),
});

export const ovningScenarioSchema = obj({ rubrik: text(), scenario: text(), fragor: textList() });

export const ovningSchema = obj({
  bra_planerat: textList(),
  oplanerade_risker: textList(),
  saknade_resurser: textList(),
  kommunikationsproblem: textList(),
  forbattringar: textList(),
  nya_quests: list(obj({ titel: text(), beskrivning: text(), kalla: KALLA, kopplad_brist: text() })),
});

export const vemKanVadSchema = obj({
  medlemmar: list(
    obj({
      namn: text(),
      kan: textList(),
      har: textList(),
      delar_uppgifter: { type: "string", enum: ["ja", "nej", "frågar"] },
    }),
  ),
  luckor: textList(),
  schema: list(obj({ uppgift: text(), ansvarig: text(), nar: text() })),
  saknas_i_gruppen: textList(),
});

export const bostadSchema = obj({
  sammanfattning: text(),
  mojliga_risker: textList(),
  mojliga_rum_med_battre_skydd: list(obj({ rum: text(), motivering: text() })),
  atgarder: list(obj({ atgard: text(), kalla: KALLA })),
  vad_bilden_inte_visar: textList(),
  forbehall: text("Vägledning, inte garanti."),
});

/** Proaktiva tips och frågor (uppgiften "tips"). */
export const tipsSchema = obj({
  tips: list(
    obj({
      kategori: {
        type: "string",
        enum: ["skydd", "ta-sig", "kop", "plan", "fraga"],
        description: "skydd = säkra platser och skyddsrum, ta-sig = hur man tar sig dit i en kris, kop = resurser att skaffa före en kris, plan = planering i gruppen, fraga = en fråga om information som saknas.",
      },
      titel: text("Kort rubrik, högst 8 ord."),
      text: text("Själva tipset eller frågan, högst 2 meningar."),
      varfor: text("Varför tipset gäller just den här gruppen, utifrån deras data."),
      kalla: KALLA,
      kalla_avsnitt: text("Avsnitt i kunskapsbasen, till exempel Vatten. Tom om AI-förslag."),
      sparas_i: {
        type: "string",
        enum: ["resurser", "planer", ""],
        description: "Bara för kategori fraga: resurser om frågan gäller saker gruppen har, planer om den gäller planer. Annars tom.",
      },
    }),
  ),
});

export interface StructuredTask {
  schema: JsonSchema;
  instruktion: string;
}

/** Uppgiftsnamn (task i /api/structured) -> schema och kort instruktion. */
export const STRUCTURED_TASKS: Record<string, StructuredTask> = {
  profil: { schema: profilSchema, instruktion: "Skapa gruppens profil utifrån indata. Lämna fält tomma i stället för att gissa." },
  analys: { schema: analysSchema, instruktion: "Analysera gruppens beredskap mot MCF:s råd. Lista brister efter vikt." },
  plan: { schema: planSchema, instruktion: "Sammanställ gruppens plan utifrån indata. Lämna fält tomma i stället för att gissa." },
  "ovning-scenario": { schema: ovningScenarioSchema, instruktion: "Skapa ett övningsscenario som passar gruppen." },
  ovning: { schema: ovningSchema, instruktion: "Analysera gruppens svar på övningen." },
  "vem-kan-vad": { schema: vemKanVadSchema, instruktion: "Sammanställ vem som kan och har vad i gruppen." },
  bostad: { schema: bostadSchema, instruktion: "Analysera bostaden. Det är vägledning, inte en garanti." },
  tips: {
    schema: tipsSchema,
    instruktion:
      "Ge gruppen 3 till 5 proaktiva tips utan att de har frågat, och 1 till 2 frågor (kategori fraga) om viktig information som saknas i profilen, till exempel vilka resurser familjen har hemma. " +
      "Tipsen ska gälla: säkra platser och närmaste skyddsrum för gruppens platser (bara avstånd som finns i kartdatan), hur man tar sig dit i en kris, vilka resurser de bör skaffa före en kris jämfört med det de redan har, och vad de bör planera. " +
      "Väg in både det som är bra och det som är dåligt i gruppens läge. Ge bara råd som stöds av kunskapsbasen; annars kalla AI-förslag. Hitta aldrig på skyddsrum, avstånd eller platser.",
  },
};
