// The group's plan (skill gruppplan, spec 4.3). Everything here is pure so it can be tested.
// The rule-based gap finder planGaps() checks the plan against MCF's advice without any AI.
import { emptyPlan } from "../state/defaultState";
import { groupPlaces, placeTitle } from "./groupShelters";
import type { AppState, GroupPlan, MapPlaceKind, PlanContact, PlanPlace, PlanResponsibility } from "../types";

/** The group's own agreement for flyglarm. An AI suggestion that the group chooses (or not), never an MCF rule. */
export const AGREEMENT_SUGGESTION = "Vid flyglarm går vi var och en till närmaste skydd. Vi letar inte efter varandra.";
/** MCF's advice (Skyddsrum, Hesa Fredrik). Shown as fixed text above the group's own agreement. */
export const MCF_SHELTER_LINE =
  "Vid flyglarm: gå omedelbart till närmaste skyddsrum eller annat skyddande utrymme där du är. Du tillhör inget särskilt skyddsrum.";
export const OKAY_SUGGESTION = "Vi skickar ett sms till gruppen med texten \"Jag är okej\" så snart vi kan.";
export const NETWORK_SUGGESTION =
  "Vi går inte ut för att leta efter varandra. Vi lyssnar på batteriradion och försöker igen vid nästa fasta tid. Papperslistan med telefonnummer finns som reserv.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ---------- Places that can be chosen ----------

export type PlaceOption = { id: string; name: string; lat: number; lng: number };

/** Places a meeting place can be picked from: the group members' own usual places that have a point on the map. */
export function getPlaceOptions(state: AppState): PlaceOption[] {
  return groupPlaces(state).map((p, i) => ({
    id: `member-${p.memberId}-${i}`,
    name: p.description ? `${placeTitle(p)} (${p.description})` : placeTitle(p),
    lat: p.lat,
    lng: p.lng,
  }));
}

export function placeFromOption(o: PlaceOption): PlanPlace {
  return { name: o.name, placeId: o.id, lat: o.lat, lng: o.lng };
}

/** A place given only by name (for example from the AI). It gets a point on the map when the group picks one. */
export function placeFromName(name: string): PlanPlace {
  return { name: name.trim() };
}

export function placeFromCoords(lat: number, lng: number, name = "Vald plats på kartan"): PlanPlace {
  return { name, lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 };
}

export function hasCoords(p: PlanPlace | null): p is PlanPlace & { lat: number; lng: number } {
  return p !== null && typeof p.lat === "number" && typeof p.lng === "number";
}

// ---------- Reading and checking saved data ----------

function cleanPlace(value: unknown): PlanPlace | null {
  if (!isRecord(value)) return null;
  const name = nonEmpty(value.name);
  if (!name) return null;
  return {
    name,
    ...(typeof value.placeId === "string" && value.placeId ? { placeId: value.placeId } : {}),
    ...(typeof value.lat === "number" && Number.isFinite(value.lat) && typeof value.lng === "number" && Number.isFinite(value.lng)
      ? { lat: value.lat, lng: value.lng }
      : {}),
  };
}

/** Turns saved data (or garbage) into a valid plan. Old data without a plan gives the empty plan. */
export function cleanPlan(value: unknown): GroupPlan {
  if (!isRecord(value)) return emptyPlan;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const contacts: PlanContact[] = Array.isArray(value.contacts)
    ? value.contacts.flatMap((c) => (isRecord(c) ? [{ who: text(c.who), contacts: text(c.contacts), when: text(c.when) }] : []))
    : [];
  const responsibilities: PlanResponsibility[] = Array.isArray(value.responsibilities)
    ? value.responsibilities.flatMap((r) => (isRecord(r) ? [{ person: text(r.person), task: text(r.task) }] : []))
    : [];
  return {
    shelterAgreement: text(value.shelterAgreement),
    okayHow: text(value.okayHow),
    networkDown: text(value.networkDown),
    contacts,
    meetingPlace: cleanPlace(value.meetingPlace),
    backupPlace: cleanPlace(value.backupPlace),
    ifMeetingUnreachable: text(value.ifMeetingUnreachable),
    responsibilities,
    papersLocation: text(value.papersLocation),
  };
}

export function planIsEmpty(plan: GroupPlan): boolean {
  return (
    !plan.shelterAgreement.trim() &&
    !plan.okayHow.trim() &&
    !plan.networkDown.trim() &&
    !plan.ifMeetingUnreachable.trim() &&
    !plan.papersLocation.trim() &&
    plan.contacts.every((c) => !c.who.trim() && !c.contacts.trim()) &&
    plan.responsibilities.every((r) => !r.person.trim() && !r.task.trim()) &&
    plan.meetingPlace === null &&
    plan.backupPlace === null
  );
}

/** The plan in the backend's format (field names of the "plan" schema in server/schemas.ts). */
export function toAiPlan(plan: GroupPlan): Record<string, unknown> {
  return {
    skydd_vid_flyglarm: plan.shelterAgreement,
    jag_ar_okej: { sa_gor_vi: plan.okayHow, om_natet_ar_nere: plan.networkDown },
    kontaktschema: plan.contacts.filter((c) => c.who.trim() || c.contacts.trim()).map((c) => ({ vem: c.who, kontaktar: c.contacts, nar: c.when })),
    motesplats: plan.meetingPlace?.name ?? "",
    reservmotesplats: plan.backupPlace?.name ?? "",
    om_motesplats_ej_nas: plan.ifMeetingUnreachable,
    ansvar: plan.responsibilities.filter((r) => r.person.trim() || r.task.trim()).map((r) => ({ person: r.person, uppgift: r.task })),
    viktiga_papper: plan.papersLocation,
  };
}

// ---------- Gaps (the app's own rules) ----------

export type PlanGapSource = "MCF" | "Ready Together" | "AI-förslag";

export type PlanGap = {
  /** Stable id, e.g. "backup". The quest made from it gets the id "plan-backup". */
  id: string;
  title: string;
  description: string;
  /** What to do, in simple words. */
  suggestion: string;
  /** Why this matters, and what is a fact (with source) and what is our own idea. */
  why: string;
  /** 1 = most important. */
  priority: number;
  source: PlanGapSource;
  sourceSection: string;
  /** A change the group can approve with one tap (same format as uppdatera_plan). */
  patch?: Record<string, unknown>;
  /** The gap concerns a place that is shown on the map. */
  mapPlace?: MapPlaceKind;
};

const RT_NOTE = "Ready Together är en brittisk källa. Appen använder en sammanfattning, inte ordagranna citat.";
const OWN_IDEA = "Att fasta tider minskar behovet av att gå ut och leta är vårt eget förslag, inte ett råd från en myndighet.";

function mentions(text: string, name: string): boolean {
  return text.toLowerCase().includes(name.trim().toLowerCase());
}

/**
 * Finds gaps in the plan and suggests improvements (spec 4.3). Pure and rule-based.
 * memberNames = the group's members from the profile, used to see that everyone is part of the contact schedule.
 */
export function planGaps(plan: GroupPlan, memberNames: string[] = [], options: { solo?: boolean } = {}): PlanGap[] {
  const gaps = planGapsAll(plan, memberNames);
  // Someone who lives alone has no tasks to divide (persona test 2026-12-22, Sara).
  return options.solo ? gaps.filter((g) => !SOLO_SKIP.has(g.id)) : gaps;
}

const SOLO_SKIP = new Set(["responsible", "responsible-incomplete", "members-contact"]);

function planGapsAll(plan: GroupPlan, memberNames: string[]): PlanGap[] {
  const gaps: PlanGap[] = [];
  const contacts = plan.contacts.filter((c) => c.who.trim() && c.contacts.trim());

  if (!plan.shelterAgreement.trim()) {
    gaps.push({
      id: "agreement",
      title: "Ingen egen överenskommelse för flyglarm",
      description: "Gruppen har inte valt hur ni gör vid flyglarm.",
      suggestion: `Förslag: "${AGREEMENT_SUGGESTION}" Ni bestämmer själva om ni vill använda det.`,
      why: "MCF: gå omedelbart till närmaste skydd där du är. Att ni också lovar att inte leta efter varandra är ett förslag från Nära, inte ett råd från MCF. Det är gruppen som bestämmer.",
      priority: 1,
      source: "AI-förslag",
      sourceSection: "Skyddsrum",
      patch: { skydd_vid_flyglarm: AGREEMENT_SUGGESTION },
    });
  }

  if (contacts.length === 0) {
    gaps.push({
      id: "contacts",
      title: "Ingen har bestämt vem som hör av sig till vem",
      description: "Planen säger inte vem som hör av sig till vem.",
      suggestion: "Skriv vem som hör av sig till vem, och vid vilka fasta tider. Till exempel varje kväll vid samma tid.",
      why: `Ready Together beskriver en daglig koll vid fast tid för personer som behöver extra stöd. ${RT_NOTE} ${OWN_IDEA}`,
      priority: 2,
      source: "Ready Together",
      sourceSection: "Schema och fasta tider",
    });
  } else {
    if (contacts.some((c) => !c.when.trim())) {
      gaps.push({
        id: "times",
        title: "Någon kontakt saknar fast tid",
        description: "Vem som hör av sig står i planen, men inte alltid när.",
        suggestion: "Skriv en tid för varje rad, så att alla vet när de hör av sig.",
        why: `Ready Together beskriver daglig koll vid en fast tid. ${RT_NOTE}`,
        priority: 3,
        source: "Ready Together",
        sourceSection: "Schema och fasta tider",
      });
    }
    const schedule = contacts.map((c) => `${c.who} ${c.contacts}`).join(" ");
    const missing = memberNames.filter((n) => n.trim() && !mentions(schedule, n));
    if (missing.length > 0) {
      gaps.push({
        id: "members-contact",
        title: `${missing.join(", ")} finns inte i kontaktschemat`,
        description: `I kontaktschemat saknas: ${missing.join(", ")}.`,
        suggestion: "Lägg till en rad där någon hör av sig till dem, eller de till någon.",
        why: "Alla i gruppen ska veta vem de hör av sig till. Det är ett förslag från Nära. MCF säger också att det ska vara frivilligt att lämna sitt nummer.",
        priority: 3,
        source: "AI-förslag",
        sourceSection: "Grannsamarbete",
      });
    }
  }

  if (!plan.networkDown.trim()) {
    gaps.push({
      id: "network",
      title: "Ingen plan för om mobilnätet inte fungerar",
      description: "Planen säger inte vad ni gör om mobilnätet inte fungerar.",
      suggestion: `Förslag: "${NETWORK_SUGGESTION}"`,
      why: "MCF: mobilnät och internet kan sluta fungera i en kris. MCF nämner också papperslistor med telefonnummer som kontaktväg. Själva texten i förslaget är ett förslag från Nära.",
      priority: 2,
      source: "MCF",
      sourceSection: "Grunder i hemberedskap",
      patch: { jag_ar_okej: { om_natet_ar_nere: NETWORK_SUGGESTION } },
    });
  }

  if (!plan.meetingPlace) {
    gaps.push({
      id: "meeting",
      title: "Ingen mötesplats efteråt",
      description: "Ni har inte valt var ni ses efter faran.",
      suggestion: "Välj en mötesplats, på kartan eller bland platserna i listan. Den gäller efteråt, inte under flyglarmet.",
      why: "MCF säger inte hur en familj kommer överens i förväg om var man ses. Det är ett förslag från Nära. Vid flyglarm gäller ändå MCF:s råd: gå till närmaste skydd där du är.",
      priority: 2,
      source: "AI-förslag",
      sourceSection: "Skyddsrum",
      mapPlace: "meeting",
    });
  }

  if (!plan.backupPlace) {
    gaps.push({
      id: "backup",
      title: "Ingen reservmötesplats",
      description: "Ni har ingen reservmötesplats om första platsen inte går att nå.",
      suggestion: "Välj en reservmötesplats på en annan plats än den första.",
      why: `Ready Together: bestäm reservplatser i förväg, ifall en plats inte går att använda. ${RT_NOTE}`,
      priority: plan.meetingPlace ? 2 : 3,
      source: "Ready Together",
      sourceSection: "Platser och lokaler",
      mapPlace: "backup",
    });
  } else if (plan.meetingPlace && (same(plan.meetingPlace.name, plan.backupPlace.name) || (plan.meetingPlace.placeId && plan.meetingPlace.placeId === plan.backupPlace.placeId))) {
    gaps.push({
      id: "same-place",
      title: "Mötesplats och reservmötesplats är samma plats",
      description: "Då finns ingen reserv om platsen inte går att nå.",
      suggestion: "Välj en annan plats som reservmötesplats.",
      why: `Ready Together: bestäm reservplatser i förväg. ${RT_NOTE}`,
      priority: 3,
      source: "Ready Together",
      sourceSection: "Platser och lokaler",
      mapPlace: "backup",
    });
  }

  if ((plan.meetingPlace || plan.backupPlace) && !plan.ifMeetingUnreachable.trim()) {
    gaps.push({
      id: "unreachable",
      title: "Vad gör ni om mötesplatsen inte går att nå?",
      description: "Planen svarar inte på den frågan.",
      suggestion: "Skriv vad ni gör, till exempel vilken plats ni går till i stället och vem som säger till de andra.",
      why: "Frågan kommer från vårt eget underlag för gruppplanen. Den är ett förslag från Nära, inte ett råd från en myndighet.",
      priority: 4,
      source: "AI-förslag",
      sourceSection: "Platser och lokaler",
    });
  }

  const rows = plan.responsibilities.filter((r) => r.person.trim() || r.task.trim());
  if (rows.length === 0) {
    gaps.push({
      id: "responsible",
      title: "Ingen är ansvarig för något",
      description: "Planen säger inte vem som gör vad.",
      suggestion: "Skriv vem som ansvarar för till exempel vatten, radio och att hjälpa någon som behöver stöd.",
      why: "MCF föreslår att grupper frågar vad var och en kan och hur de kan hjälpas åt. Att dela upp ansvaret i en plan är ett förslag från Nära.",
      priority: 3,
      source: "AI-förslag",
      sourceSection: "Grannsamarbete",
    });
  } else if (rows.some((r) => !r.person.trim() || !r.task.trim())) {
    gaps.push({
      id: "responsible-incomplete",
      title: "En uppgift saknar ansvarig, eller en person saknar uppgift",
      description: "Någon rad under Vem gör vad är ofullständig.",
      suggestion: "Fyll i både vem och vad på varje rad.",
      why: "En uppgift utan ansvarig riskerar att inte bli gjord. Det är ett förslag från Nära.",
      priority: 3,
      source: "AI-förslag",
      sourceSection: "Grannsamarbete",
    });
  }

  if (!plan.okayHow.trim()) {
    gaps.push({
      id: "okay",
      title: "Ni har inte bestämt hur ni säger att ni är okej",
      description: "Planen säger inte hur ni ger besked till varandra.",
      suggestion: `Förslag: "${OKAY_SUGGESTION}"`,
      why: "MCF intervjuade Valeriia, 20 år, i Kyjiv. Hon vill kunna använda sin powerbank vid flyglarm för att säga till familjen att hon är okej. Knappen Jag är okej i Nära är vårt förslag på hur.",
      priority: 4,
      source: "MCF",
      sourceSection: "Röster från Ukraina",
      patch: { jag_ar_okej: { sa_gor_vi: OKAY_SUGGESTION } },
    });
  }

  if (!plan.papersLocation.trim()) {
    gaps.push({
      id: "papers",
      title: "Ni har inte skrivit var viktiga papper finns",
      description: "Planen säger inte var papperen finns.",
      suggestion: "Skriv var viktiga papper förvaras, så att alla i gruppen hittar dem.",
      why: "MCF (Utrymning): förvara viktiga papper så att alla i familjen hittar dem.",
      priority: 4,
      source: "MCF",
      sourceSection: "Utrymning",
    });
  }

  return gaps.sort((a, b) => a.priority - b.priority);
}

export function planGapQuestId(gapId: string): string {
  return `plan-${gapId}`;
}

// ---------- the AI's plan (task "plan") ----------

function strings(v: unknown): v is string {
  return typeof v === "string";
}

export type AiPlanReview = {
  /** The plan as the AI wrote it, in the same format as uppdatera_plan. */
  changes: Record<string, unknown>;
  gaps: string[];
  suggestions: string[];
};

/** Checks the AI's answer against the "plan" schema. Returns null if something is missing or has the wrong type. */
export function parseAiPlan(data: unknown): AiPlanReview | null {
  if (!isRecord(data)) return null;
  const okay = data.jag_ar_okej;
  if (
    !strings(data.skydd_vid_flyglarm) ||
    !isRecord(okay) || !strings(okay.sa_gor_vi) || !strings(okay.om_natet_ar_nere) ||
    !Array.isArray(data.kontaktschema) ||
    !strings(data.motesplats) || !strings(data.reservmotesplats) || !strings(data.om_motesplats_ej_nas) ||
    !Array.isArray(data.ansvar) ||
    !strings(data.viktiga_papper) ||
    !Array.isArray(data.luckor) || !data.luckor.every(strings) ||
    !Array.isArray(data.forslag) || !data.forslag.every(strings)
  ) {
    return null;
  }
  for (const c of data.kontaktschema) {
    if (!isRecord(c) || !strings(c.vem) || !strings(c.kontaktar) || !strings(c.nar)) return null;
  }
  for (const a of data.ansvar) {
    if (!isRecord(a) || !strings(a.person) || !strings(a.uppgift)) return null;
  }
  const { luckor, forslag, ...changes } = data;
  return { changes, gaps: luckor as string[], suggestions: forslag as string[] };
}

// ---------- Approving changes (uppdatera_plan) ----------

export type ApplyPlanResult = { state: AppState; applied: string[]; ignored: string[] };

type TextKey = "shelterAgreement" | "okayHow" | "networkDown" | "ifMeetingUnreachable" | "papersLocation";

/**
 * Merges the "andringar" object of an uppdatera_plan proposal into the plan. Field names follow the "plan" schema
 * (skydd_vid_flyglarm, jag_ar_okej, kontaktschema, motesplats ...). Unknown fields are ignored.
 * Lists are added to, not replaced. keepExisting = fill only what is empty (used for the AI's whole draft).
 */
export function applyPlanChanges(state: AppState, andringar: unknown, opts: { keepExisting?: boolean } = {}): ApplyPlanResult {
  let raw: unknown = andringar;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  const applied: string[] = [];
  if (!isRecord(raw)) return { state, applied, ignored: [] };

  let plan = state.plan;
  const keep = opts.keepExisting === true;

  const setText = (key: TextKey, value: unknown, label: string) => {
    const t = nonEmpty(value);
    if (!t || t === plan[key]) return;
    if (keep && plan[key].trim()) return;
    plan = { ...plan, [key]: t };
    applied.push(`${label}: ${t}`);
  };
  const setPlace = (key: "meetingPlace" | "backupPlace", value: unknown, label: string) => {
    const name = nonEmpty(value);
    if (!name) return;
    const current = plan[key];
    if (current && same(current.name, name)) return;
    if (keep && current) return;
    plan = { ...plan, [key]: placeFromName(name) };
    applied.push(`${label}: ${name}`);
  };

  setText("shelterAgreement", raw.skydd_vid_flyglarm, "Överenskommelse vid flyglarm");
  const okay = isRecord(raw.jag_ar_okej) ? raw.jag_ar_okej : null;
  if (okay) {
    setText("okayHow", okay.sa_gor_vi, "Så säger vi att vi är okej");
    setText("networkDown", okay.om_natet_ar_nere, "Om mobilnätet inte fungerar");
  }
  setPlace("meetingPlace", raw.motesplats, "Mötesplats");
  setPlace("backupPlace", raw.reservmotesplats, "Reservmötesplats");
  setText("ifMeetingUnreachable", raw.om_motesplats_ej_nas, "Om mötesplatsen inte går att nå");
  setText("papersLocation", raw.viktiga_papper, "Viktiga papper finns");

  if (Array.isArray(raw.kontaktschema)) {
    const contacts = [...plan.contacts];
    let changed = false;
    for (const c of raw.kontaktschema) {
      if (!isRecord(c)) continue;
      const who = nonEmpty(c.vem);
      const to = nonEmpty(c.kontaktar);
      const when = nonEmpty(c.nar) ?? "";
      if (!who || !to) continue;
      const i = contacts.findIndex((x) => same(x.who, who) && same(x.contacts, to));
      if (i >= 0) {
        if (when && !contacts[i].when.trim()) {
          contacts[i] = { ...contacts[i], when };
          changed = true;
          applied.push(`Tid för ${who} → ${to}: ${when}`);
        }
        continue;
      }
      contacts.push({ who, contacts: to, when });
      changed = true;
      applied.push(`${who} hör av sig till ${to}${when ? `, ${when}` : ""}`);
    }
    if (changed) plan = { ...plan, contacts };
  }

  if (Array.isArray(raw.ansvar)) {
    const rows = [...plan.responsibilities];
    let changed = false;
    for (const r of raw.ansvar) {
      if (!isRecord(r)) continue;
      const person = nonEmpty(r.person);
      const task = nonEmpty(r.uppgift);
      if (!person || !task) continue;
      if (rows.some((x) => same(x.person, person) && same(x.task, task))) continue;
      rows.push({ person, task });
      changed = true;
      applied.push(`${person} ansvarar för: ${task}`);
    }
    if (changed) plan = { ...plan, responsibilities: rows };
  }

  return { state: plan === state.plan ? state : { ...state, plan }, applied, ignored: [] };
}
