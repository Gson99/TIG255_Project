// Profile helpers: consent (spec 9), the profile sent to the AI, and applying AI proposals.
// Everything here is pure (AppState in, AppState out) so it can be tested without a browser.
import type { AgeGroup, AppState, GroupMember, HousingType, MemberPlace, PlaceKind, TargetId } from "../types";
import { skillLabel, thingLabel } from "./vemKanVad";

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ---------- Consent ----------

export function hasConsent(state: AppState): boolean {
  return state.consent.sensitive;
}

/** The user agrees that health, special needs and medicine are saved here and may be sent to the AI. */
export function giveConsent(state: AppState): AppState {
  return { ...state, consent: { sensitive: true, asked: true } };
}

/** The user said no. Nothing sensitive is stored. */
export function declineConsent(state: AppState): AppState {
  return revokeConsent(state);
}

/** Withdraws consent and deletes the sensitive fields (special needs, medicine, medicine stock and target). */
export function revokeConsent(state: AppState): AppState {
  const inventory = { ...state.inventory };
  delete inventory.medicine;
  const targetOverrides = { ...state.targetOverrides };
  delete targetOverrides.medicine;
  return {
    ...state,
    consent: { sensitive: false, asked: true },
    household: { ...state.household, prescriptionMedicine: false },
    inventory,
    targetOverrides,
    profile: {
      ...state.profile,
      medicineNote: "",
      members: state.profile.members.map((m) => {
        const copy = { ...m };
        delete copy.specialNeeds;
        return copy;
      }),
    },
  };
}

// ---------- Profile sent to the AI ----------

const SKIPPED_LABELS: Record<string, string> = {
  vuxna: "antal vuxna",
  barn: "antal barn",
  medlemmar: "gruppmedlemmar",
  alder: "ålder",
  behov: "särskilda behov",
  husdjur: "husdjur",
  bostad: "bostadstyp",
  vaning: "våningsplan",
  kallare: "källare",
  brunn: "egen brunn",
  "lager-vatten": "vattenförråd",
  "lager-mat": "matförråd",
  "lager-kontanter": "kontanter",
  resurser: "utrustning hemma",
  medicin: "receptbelagd medicin",
  "medicin-notering": "notering om medicin",
  dagplats: "var användaren är dagtid",
  plats: "medlemmars vanliga platser dagtid",
  planer: "befintliga planer",
};

function skippedLabels(skipped: string[]): string[] {
  const labels = skipped.map((id) => SKIPPED_LABELS[id.split(":")[0]]).filter((l): l is string => Boolean(l));
  return [...new Set(labels)];
}

/**
 * The profile in the backend's format (same field names as the "profil" schema in server/schemas.ts).
 * Without consent, health, special needs and medicine are left out completely (spec 9).
 */
export function toAiProfile(state: AppState): Record<string, unknown> {
  const { household: h, profile: p, inventory } = state;
  const consent = hasConsent(state);

  const resurser: Record<string, string> = {};
  if (inventory.water !== undefined) resurser.vatten = `${inventory.water} liter`;
  if (inventory.food !== undefined) resurser.mat = `${inventory.food} dagar`;
  if (inventory.cash !== undefined) resurser.kontanter = `${inventory.cash} kr`;
  if (consent && inventory.medicine !== undefined) resurser.medicin = `${inventory.medicine} dagar`;
  if (p.resources) resurser.utrustning = p.resources;

  return {
    samtycke_kanslig_information: consent,
    hushall: {
      antal_personer: h.adults + h.children,
      antal_vuxna: h.adults,
      antal_barn: h.children,
      ...(consent ? { receptbelagd_medicin: h.prescriptionMedicine ? "ja" : "nej" } : {}),
      ...(consent && p.medicineNote ? { medicin_notering: p.medicineNote } : {}),
    },
    medlemmar: p.members.map((m) => ({
      namn: m.name,
      alder: m.ageGroup ?? "",
      ...(consent && m.specialNeeds ? { sarskilda_behov: m.specialNeeds } : {}),
      vanliga_platser: m.places.map((pl) => ({ typ: pl.kind, beskrivning: pl.description })),
      // "Vem kan vad?" is only sent for members who said "ja" to sharing (voluntary, spec 4.6).
      ...(m.share === "ja" && m.skills?.length ? { kan: m.skills.map(skillLabel) } : {}),
      ...(m.share === "ja" && m.things?.length ? { har: m.things.map(thingLabel) } : {}),
    })),
    husdjur: h.pets ? ["husdjur finns"] : [],
    bostad: {
      typ: h.housingKnown ? h.housingType : "okänd",
      vaning: p.floor,
      kallare: p.basement === null ? "vet ej" : p.basement ? "ja" : "nej",
      egen_brunn: h.privateWell ? "ja" : "nej",
    },
    resurser,
    befintliga_planer: p.existingPlans,
    saknas: skippedLabels(p.skipped),
  };
}

// ---------- Applying changes from the AI (uppdatera_profil) ----------

export type ApplyResult = {
  state: AppState;
  /** Swedish lines describing what changed (shown in the suggestion card). */
  applied: string[];
  /** Swedish lines for what was left out, e.g. sensitive data without consent. */
  ignored: string[];
};

/** "20 liter" -> 20, "1 000 kr" -> 1000, "2,5" -> 2.5. Returns null if there is no number. */
export function parseAmount(text: string): number | null {
  const m = /\d[\d\s]*(?:[.,]\d+)?/.exec(text);
  if (!m) return null;
  const n = Number(m[0].replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function ageFromNumber(n: number): AgeGroup | undefined {
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n < 18 ? "barn" : n >= 65 ? "äldre" : "vuxen";
}

/** 35 -> vuxen, 8 -> barn, 80 -> äldre; "barn", "äldre" etc. are recognised as words. Unknown -> undefined. */
export function parseAgeGroup(value: unknown): AgeGroup | undefined {
  if (typeof value === "number") return ageFromNumber(value);
  if (typeof value !== "string") return undefined;
  const t = value.trim().toLowerCase();
  if (!t) return undefined;
  if (/^\d+$/.test(t)) return ageFromNumber(Number(t));
  if (t.startsWith("barn") || t.startsWith("tonår") || t.startsWith("ung")) return "barn";
  if (t.startsWith("äldre") || t.startsWith("pension") || t.startsWith("senior")) return "äldre";
  if (t.startsWith("vuxen")) return "vuxen";
  return undefined;
}

export function parseHousing(value: unknown): HousingType | undefined {
  if (typeof value !== "string") return undefined;
  const t = value.toLowerCase();
  if (t.includes("lägenhet") || t.includes("lagenhet")) return "lägenhet";
  if (t.includes("radhus") || t.includes("parhus") || t.includes("kedjehus")) return "radhus";
  if (t.includes("villa") || t.includes("hus")) return "villa";
  return undefined;
}

function parseYesNo(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return null;
  const t = value.trim().toLowerCase();
  if (t === "ja") return true;
  if (t === "nej") return false;
  return null;
}

/** A whole number from a number or a string such as "2". */
function count(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && /^\s*\d+\s*$/.test(value) ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** A member name without notes in brackets, for matching. */
function memberKey(name: string): string {
  return name.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parsePlaces(value: unknown): MemberPlace[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((p) => {
    if (!isRecord(p)) return [];
    const kind = ["hem", "jobb", "skola", "annat"].includes(p.typ as string) ? (p.typ as PlaceKind) : "annat";
    const description = nonEmpty(p.beskrivning);
    return description ? [{ kind, description }] : [];
  });
}

const INVENTORY_KEYS: [string, TargetId, string][] = [
  ["vatten", "water", "vattenförråd"],
  ["mat", "food", "matförråd"],
  ["kontanter", "cash", "kontanter"],
];

/**
 * Merges the "andringar" object of an uppdatera_profil proposal into the state.
 * Field names follow toAiProfile(). Unknown fields are ignored. Sensitive fields are dropped without consent.
 */
export function applyProfileChanges(state: AppState, andringar: unknown): ApplyResult {
  const applied: string[] = [];
  const ignored: string[] = [];
  if (!isRecord(andringar)) return { state, applied, ignored };

  const consent = hasConsent(state);
  let sensitiveDropped = false;
  let next: AppState = state;
  const set = (patch: Partial<AppState>) => {
    next = { ...next, ...patch };
  };

  // The AI sometimes uses other field names (persona test 2026-12-22): fields at the top level are read as hushall too.
  const hushall = isRecord(andringar.hushall) ? andringar.hushall : "antal_vuxna" in andringar || "vuxna" in andringar ? andringar : null;
  if (hushall) {
    let { adults, children } = next.household;
    const vuxna = count(hushall.antal_vuxna ?? hushall.vuxna);
    const barn = count(hushall.antal_barn ?? hushall.barn);
    const totalt = count(hushall.antal_personer ?? hushall.personer);
    if (barn !== null && barn >= 0 && barn <= 10) children = barn;
    if (vuxna !== null && vuxna >= 1 && vuxna <= 10) adults = vuxna;
    else if (totalt !== null && totalt >= 1 && totalt <= 20) adults = Math.min(10, Math.max(1, totalt - children));
    if (adults !== next.household.adults || children !== next.household.children) {
      set({ household: { ...next.household, adults, children } });
      applied.push(`Hushållet: ${adults} vuxna och ${children} barn`);
    }
    if ("receptbelagd_medicin" in hushall || "medicin_notering" in hushall) {
      if (!consent) sensitiveDropped = true;
      else {
        const yes = parseYesNo(hushall.receptbelagd_medicin);
        if (yes !== null && yes !== next.household.prescriptionMedicine) {
          set({ household: { ...next.household, prescriptionMedicine: yes } });
          applied.push(`Receptbelagd medicin: ${yes ? "ja" : "nej"}`);
        }
        const note = nonEmpty(hushall.medicin_notering);
        if (note && note !== next.profile.medicineNote) {
          set({ profile: { ...next.profile, medicineNote: note } });
          applied.push("Notering om medicin");
        }
      }
    }
  }

  if (Array.isArray(andringar.medlemmar)) {
    const members = [...next.profile.members];
    let membersChanged = false;
    for (const raw of andringar.medlemmar) {
      if (!isRecord(raw)) continue;
      const name = nonEmpty(raw.namn);
      if (!name) continue;
      // "Vuxen 2 (fru)" is the same person as "Vuxen 2" (persona test 2026-12-22: the wife was added twice).
      const key = memberKey(name);
      const index = members.findIndex((m) => memberKey(m.name) === key);
      const base: GroupMember = index >= 0 ? members[index] : { id: newId(), name, places: [] };
      const updated: GroupMember = { ...base };
      const age = parseAgeGroup(raw.alder);
      if (age) updated.ageGroup = age;
      const places = parsePlaces(raw.vanliga_platser);
      // Points on the map that the user chose are kept for places the AI describes again.
      if (places.length > 0) {
        updated.places = places.map((p) => {
          const old = base.places.find((o) => o.kind === p.kind && o.description.trim().toLowerCase() === p.description.toLowerCase());
          return old && old.lat !== undefined && old.lng !== undefined ? { ...p, lat: old.lat, lng: old.lng } : p;
        });
      }
      if ("sarskilda_behov" in raw) {
        const need = nonEmpty(raw.sarskilda_behov);
        if (need) {
          if (consent) updated.specialNeeds = need;
          else sensitiveDropped = true;
        }
      }
      if (nonEmpty(raw.medicin) && !consent) sensitiveDropped = true;
      if (index >= 0) {
        if (JSON.stringify(updated) !== JSON.stringify(base)) {
          members[index] = updated;
          membersChanged = true;
          applied.push(`Uppdaterade ${name}`);
        }
      } else {
        members.push(updated);
        membersChanged = true;
        applied.push(`La till ${name} i gruppen`);
      }
    }
    if (membersChanged) {
      set({ profile: { ...next.profile, members } });
    }
  }

  const husdjur = andringar.husdjur;
  const pets = Array.isArray(husdjur)
    ? husdjur.length > 0
    : typeof husdjur === "boolean"
      ? husdjur
      : typeof husdjur === "string" && husdjur.trim()
        ? !/^(nej|inga|inget)\b/i.test(husdjur.trim())
        : null;
  if (pets !== null) {
    if (pets !== next.household.pets) {
      set({ household: { ...next.household, pets } });
      applied.push(`Husdjur: ${pets ? "ja" : "nej"}`);
    }
  }

  const bostad = isRecord(andringar.bostad) ? andringar.bostad : null;
  if (bostad) {
    const typ = parseHousing(bostad.typ);
    if (typ && (typ !== next.household.housingType || !next.household.housingKnown)) {
      set({
        household: { ...next.household, housingType: typ, housingKnown: true, privateWell: typ === "lägenhet" ? false : next.household.privateWell },
      });
      applied.push(`Bostad: ${typ}`);
    }
    const vaning = nonEmpty(bostad.vaning);
    if (vaning && vaning !== next.profile.floor) {
      set({ profile: { ...next.profile, floor: vaning } });
      applied.push(`Våningsplan: ${vaning}`);
    }
    const kallare = parseYesNo(bostad.kallare);
    if (kallare !== null && kallare !== next.profile.basement) {
      set({ profile: { ...next.profile, basement: kallare } });
      applied.push(`Källare: ${kallare ? "ja" : "nej"}`);
    }
    const brunn = parseYesNo(bostad.egen_brunn);
    if (brunn !== null && next.household.housingType !== "lägenhet" && brunn !== next.household.privateWell) {
      set({ household: { ...next.household, privateWell: brunn } });
      applied.push(`Egen brunn: ${brunn ? "ja" : "nej"}`);
    }
  }

  const resurser = isRecord(andringar.resurser) ? andringar.resurser : null;
  if (resurser) {
    const raw = resurser.utrustning;
    const utrustning = Array.isArray(raw) ? nonEmpty(raw.filter((x) => typeof x === "string").join(", ")) : nonEmpty(raw);
    const old = next.profile.resources?.trim() ?? "";
    // Equipment told in several answers is added to, not replaced.
    if (utrustning && !old.toLowerCase().includes(utrustning.toLowerCase())) {
      const merged = old && !utrustning.toLowerCase().includes(old.toLowerCase()) ? `${old}, ${utrustning}` : utrustning;
      set({ profile: { ...next.profile, resources: merged } });
      applied.push(`Utrustning: ${utrustning}`);
    }
    for (const [key, targetId, label] of INVENTORY_KEYS) {
      const value = resurser[key];
      const text = typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
      const amount = parseAmount(text);
      if (amount !== null && amount !== next.inventory[targetId]) {
        set({ inventory: { ...next.inventory, [targetId]: amount } });
        applied.push(`${label.charAt(0).toUpperCase()}${label.slice(1)}: ${text.trim()}`);
      }
    }
    if (nonEmpty(resurser.medicin) && !consent) sensitiveDropped = true;
  }

  const planer = nonEmpty(andringar.befintliga_planer);
  if (planer && planer !== next.profile.existingPlans) {
    set({ profile: { ...next.profile, existingPlans: planer } });
    applied.push("Befintliga planer");
  }

  if (sensitiveDropped) {
    ignored.push("Uppgifter om hälsa, särskilda behov eller medicin sparades inte, eftersom du inte har gett samtycke.");
  }
  return { state: next, applied, ignored };
}
