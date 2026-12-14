import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import type { AppState, GroupMember } from "../types";
import { applyPlanChanges } from "./plan";
import { buildClaudeContext } from "./ai/context";
import { simulatedAdapter } from "./ai/simulated";
import { AiError, type AiAdapter } from "./ai/types";
import { toAiProfile } from "./profile";
import { MAX_TASKS_PER_PERSON, parseAiVemKanVad, sanitizeAiVemKanVad, summarizeVemKanVad, toAiVemKanVad, vemKanVadPlanPatch } from "./vemKanVad";
import { runAiVemKanVad } from "./vemKanVadRunner";

const anna: GroupMember = { id: "a", name: "Anna", ageGroup: "vuxen", places: [], share: "ja", skills: ["forsta-hjalpen", "el", "Barnpassning"], things: ["elverk"] };
const erik: GroupMember = { id: "e", name: "Erik", ageGroup: "vuxen", places: [], share: "ja", skills: ["vatten-avlopp", "matlagning"], things: ["bil", "radio"] };
const sara: GroupMember = { id: "s", name: "Sara", ageGroup: "vuxen", places: [], share: "nej" };
const morfar: GroupMember = { id: "m", name: "morfar", ageGroup: "äldre", places: [] };
const lisa: GroupMember = { id: "l", name: "Lisa", ageGroup: "barn", places: [] };

const withMembers = (members: GroupMember[]): AppState => ({ ...defaultState, profile: { ...defaultState.profile, members } });

describe("summarizeVemKanVad", () => {
  it("visar vad gruppen har och vad som saknas, med källetiketter", () => {
    const s = summarizeVemKanVad(withMembers([anna, erik]));
    expect(s.noData).toBe(false);
    const firstAid = s.haveSkills.find((i) => i.label === "Första hjälpen");
    expect(firstAid).toMatchObject({ who: ["Anna"], source: "Ready Together" });
    expect(s.haveSkills.find((i) => i.label === "El")).toMatchObject({ source: "MCF" });
    // Free text is kept and marked as the group's own.
    expect(s.haveSkills.find((i) => i.label === "Barnpassning")).toMatchObject({ who: ["Anna"], source: "Din grupp" });
    expect(s.missingSkills.map((i) => i.label)).toContain("Lås");
    expect(s.missingSkills.map((i) => i.label)).not.toContain("El");
    expect(s.haveThings.map((i) => i.label)).toEqual(expect.arrayContaining(["Elverk", "Bil", "Radio"]));
    expect(s.missingThings.map((i) => i.label)).toEqual(expect.arrayContaining(["Verktyg", "Förvaringsplats"]));
  });

  it("säger att inget är ifyllt i stället för att lista allt som saknas", () => {
    const s = summarizeVemKanVad(withMembers([{ id: "x", name: "Kim", places: [] }]));
    expect(s.noData).toBe(true);
  });

  it("MCF:s tre frågor besvaras", () => {
    const s = summarizeVemKanVad(withMembers([anna, sara]));
    expect(s.questions.map((q) => q.question)).toEqual(["Vilka bor här?", "Vad kan var och en?", "Hur kan vi hjälpas åt?"]);
    expect(s.questions[0].answer).toBe("Anna, Sara");
    expect(s.questions[1].answer).toContain("Sara: vill inte dela");
    expect(s.questions.every((q) => q.source === "MCF")).toBe(true);
  });

  it("schemat fördelar uppgifterna jämnt och ger alla en reserv", () => {
    const s = summarizeVemKanVad(withMembers([anna, erik, { id: "k", name: "Kim", ageGroup: "vuxen", places: [] }]));
    const loads = new Map<string, number>();
    for (const r of s.schedule) if (r.assignee) loads.set(r.assignee, (loads.get(r.assignee) ?? 0) + 1);
    const counts = [...loads.values()];
    expect(counts).toHaveLength(3);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    expect(Math.max(...counts)).toBeLessThanOrEqual(MAX_TASKS_PER_PERSON);
    for (const r of s.schedule) {
      expect(r.reserve).not.toBeNull();
      expect(r.reserve).not.toBe(r.assignee);
    }
    // A fitting skill decides between people with the same load.
    expect(s.schedule.find((r) => r.task === "Ordna vatten")?.assignee).toBe("Erik");
  });

  it("ingen får fler än tre uppgifter, resten blir utan ansvarig", () => {
    const s = summarizeVemKanVad(withMembers([anna]));
    expect(s.schedule.filter((r) => r.assignee === "Anna")).toHaveLength(MAX_TASKS_PER_PERSON);
    expect(s.schedule.some((r) => r.assignee === "")).toBe(true);
  });

  it("barn och den som inte vill dela får inga uppgifter", () => {
    const s = summarizeVemKanVad(withMembers([anna, erik, sara, lisa]));
    const names = s.schedule.map((r) => r.assignee);
    expect(names).not.toContain("Sara");
    expect(names).not.toContain("Lisa");
    expect(s.notSharing).toEqual(["Sara"]);
  });

  it("daglig koll vid fast tid för den som behöver extra stöd, gjord av någon annan", () => {
    const s = summarizeVemKanVad(withMembers([anna, erik, morfar]));
    expect(s.dailyCheck.needers).toEqual(["morfar"]);
    expect(s.dailyCheck.source).toBe("Ready Together");
    const row = s.schedule.find((r) => r.checkOn === "morfar");
    expect(row).toBeDefined();
    expect(row?.assignee).not.toBe("morfar");
    expect(row?.assignee).not.toBe("");
    expect(row?.when).toBe("Varje dag vid en fast tid");
    expect(row?.source).toBe("Ready Together");
  });

  it("påminner om vem som kanske saknas: unga, funktionsnedsättning, tillfälligt boende", () => {
    const text = summarizeVemKanVad(withMembers([anna])).reminders.map((r) => r.text).join(" ");
    expect(text).toMatch(/Unga/);
    expect(text).toMatch(/funktionsnedsättning/);
    expect(text).toMatch(/tillfälligt/);
  });

  it("nämner inga brittiska organisationsnamn", () => {
    const s = summarizeVemKanVad(withMembers([anna, erik, morfar]));
    expect(JSON.stringify(s)).not.toMatch(/Priority Services|Resilience Forum|Risk Register|rest centre|BBC|National Emergencies/i);
  });

  it("den som vill dela inte räknas med i sammanställningen", () => {
    const s = summarizeVemKanVad(withMembers([{ ...anna, share: "nej" }]));
    expect(s.haveSkills).toEqual([]);
    expect(s.members[0].skills).toEqual([]);
  });
});

describe("vemKanVadPlanPatch", () => {
  it("ger Vem gör vad och vem hör av sig, och kan läggas i planen", () => {
    const state = withMembers([anna, erik, morfar]);
    const patch = vemKanVadPlanPatch(summarizeVemKanVad(state).schedule);
    const { state: next, applied } = applyPlanChanges(state, patch);
    expect(applied.length).toBeGreaterThan(0);
    expect(next.plan.responsibilities.length).toBeGreaterThan(0);
    expect(next.plan.contacts).toHaveLength(1);
    expect(next.plan.contacts[0]).toMatchObject({ contacts: "morfar", when: "Varje dag vid en fast tid" });
  });
});

describe("vill inte dela utesluts ur AI-kontext", () => {
  const state = withMembers([anna, { ...erik, share: "nej" }, { ...morfar, skills: ["el"], things: ["bil"] }]);

  it("toAiVemKanVad skickar bara kunskaper och saker för den som sagt ja", () => {
    const ai = toAiVemKanVad(state);
    expect(ai.medlemmar.find((m) => m.namn === "Anna")).toMatchObject({ delar_uppgifter: "ja", kan: ["Första hjälpen", "El", "Barnpassning"], har: ["Elverk"] });
    expect(ai.medlemmar.find((m) => m.namn === "Erik")).toBeUndefined();
    expect(ai.medlemmar.find((m) => m.namn === "morfar")).toEqual({ namn: "morfar", kan: [], har: [], delar_uppgifter: "frågar" });
    expect(JSON.stringify(ai)).not.toMatch(/Vatten|Matlagning|Radio|Bil/);
  });

  it("profilen och hela kontexten har bara kunskaper från dem som sagt ja", () => {
    const json = JSON.stringify(buildClaudeContext(state, "vem-kan-vad"));
    expect(json).toContain("Elverk");
    expect(json).not.toContain("Matlagning");
    expect(json).not.toContain("Radio");
    expect(toAiProfile(state).medlemmar).toHaveLength(3);
  });

  it("sanitize tömmer det Claude svarar om någon som inte sagt ja", () => {
    const ai = parseAiVemKanVad({
      medlemmar: [
        { namn: "Anna", kan: ["El"], har: [], delar_uppgifter: "ja" },
        { namn: "Erik", kan: ["Vatten"], har: ["Bil"], delar_uppgifter: "ja" },
      ],
      luckor: [],
      schema: [],
      saknas_i_gruppen: [],
    });
    const clean = sanitizeAiVemKanVad(ai!, state);
    expect(clean.members[0]).toMatchObject({ name: "Anna", skills: ["El"], shares: "ja" });
    expect(clean.members[1]).toEqual({ name: "Erik", skills: [], things: [], shares: "nej" });
  });

  it("sanitize tar bort ansvarig i schemat för nej-medlemmar och barn", () => {
    const st = withMembers([anna, { ...erik, share: "nej" }, lisa]);
    const ai = parseAiVemKanVad({
      medlemmar: [],
      luckor: [],
      schema: [
        { uppgift: "Vatten", ansvarig: "Erik", nar: "Varje dag" },
        { uppgift: "Mat", ansvarig: " lisa ", nar: "Varje dag" },
        { uppgift: "El", ansvarig: "Anna och Erik", nar: "Varje dag" },
        { uppgift: "Lås", ansvarig: "Anna", nar: "Varje dag" },
      ],
      saknas_i_gruppen: [],
    });
    const clean = sanitizeAiVemKanVad(ai!, st);
    expect(clean.schedule.map((r) => r.assignee)).toEqual(["", "", "", "Anna"]);
    expect((vemKanVadPlanPatch(clean.schedule.map((r) => ({ ...r }))).ansvar as unknown[]).length).toBe(1);
  });

  it("nej-medlemmar får ingen daglig koll och räknas inte upp", () => {
    const s = summarizeVemKanVad(withMembers([anna, erik, { ...morfar, share: "nej" }]));
    expect(s.dailyCheck.needers).toEqual([]);
    expect(s.dailyCheck.text).not.toContain("morfar");
    expect(s.schedule.some((r) => r.checkOn)).toBe(false);
  });
});

describe("parseAiVemKanVad", () => {
  const good = {
    medlemmar: [{ namn: "Anna", kan: ["El"], har: ["Elverk"], delar_uppgifter: "ja" }],
    luckor: ["Ingen kan lås"],
    schema: [{ uppgift: "Vatten", ansvarig: "Anna", nar: "Varje dag" }],
    saknas_i_gruppen: ["Unga"],
  };

  it("godkänner ett svar som följer schemat", () => {
    expect(parseAiVemKanVad(good)).toEqual({
      members: [{ name: "Anna", skills: ["El"], things: ["Elverk"], shares: "ja" }],
      gaps: ["Ingen kan lås"],
      schedule: [{ task: "Vatten", assignee: "Anna", when: "Varje dag" }],
      missingInGroup: ["Unga"],
    });
  });

  it("avvisar fel format", () => {
    expect(parseAiVemKanVad(null)).toBeNull();
    expect(parseAiVemKanVad("text")).toBeNull();
    expect(parseAiVemKanVad({ ...good, luckor: "x" })).toBeNull();
    expect(parseAiVemKanVad({ ...good, medlemmar: [{ namn: "Anna", kan: [], har: [], delar_uppgifter: "kanske" }] })).toBeNull();
    expect(parseAiVemKanVad({ ...good, schema: [{ uppgift: "x" }] })).toBeNull();
    const { saknas_i_gruppen: _drop, ...missing } = good;
    expect(parseAiVemKanVad(missing)).toBeNull();
  });
});

describe("runAiVemKanVad (Claude-läge med reserv)", () => {
  const state = withMembers([anna]);
  const claude = (structured: AiAdapter["structured"]): AiAdapter => ({ ...simulatedAdapter, mode: "claude", label: "Claude", structured });
  const good = {
    medlemmar: [{ namn: "Anna", kan: ["El"], har: [], delar_uppgifter: "ja" }],
    luckor: [],
    schema: [],
    saknas_i_gruppen: [],
  };

  it("simulerat läge skickar inget och ger null utan notis", async () => {
    expect(await runAiVemKanVad(simulatedAdapter, state)).toEqual({ result: null, sources: [] });
  });

  it("använder Claudes svar när det följer schemat, och skickar rätt uppgift och skill", async () => {
    let seen: unknown[] = [];
    const r = await runAiVemKanVad(
      claude(async (...args) => {
        seen = args;
        return { data: good, sources: [{ label: "MCF, Grannsamarbete" }] };
      }),
      state,
    );
    expect(seen[0]).toBe("vem-kan-vad");
    expect(seen[1]).toBe("vem-kan-vad");
    expect(r.result?.members[0].name).toBe("Anna");
    expect(r.sources).toHaveLength(1);
    expect(r.note).toBeUndefined();
  });

  it("fel format ger reserv med notis", async () => {
    const r = await runAiVemKanVad(claude(async () => ({ data: { fel: true }, sources: [] })), state);
    expect(r.result).toBeNull();
    expect(r.note).toContain("fel format");
  });

  it("nätverksfel och vägran ger reserv med notis", async () => {
    const net = await runAiVemKanVad(claude(async () => { throw new AiError("network", "x"); }), state);
    expect(net.result).toBeNull();
    expect(net.note).toContain("Claude kunde inte nås");
    const refusal = await runAiVemKanVad(claude(async () => { throw new AiError("refusal", "Claude vill inte svara på det."); }), state);
    expect(refusal.note).toContain("Claude vill inte svara på det.");
  });
});

describe("sparad data", () => {
  it("kunskaper, saker, delningsval och avfärdade tips överlever sparning och laddning", async () => {
    const { migrateState } = await import("../state/migrate");
    const saved = { ...withMembers([anna, sara]), dismissedTips: ["plan-backup"] };
    const loaded = migrateState(JSON.parse(JSON.stringify(saved)));
    expect(loaded.profile.members[0]).toMatchObject({ skills: anna.skills, things: anna.things, share: "ja" });
    expect(loaded.profile.members[1].share).toBe("nej");
    expect(loaded.dismissedTips).toEqual(["plan-backup"]);
    expect(migrateState({ version: 2, profile: { members: [{ id: "x", name: "Y", places: [], share: "kanske", skills: [1, "el"] }] } }).profile.members[0]).toMatchObject({ skills: ["el"] });
  });
});
