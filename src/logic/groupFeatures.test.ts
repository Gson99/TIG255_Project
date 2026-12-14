import { describe, expect, it } from "vitest";
import { defaultState, emptyPlan } from "../state/defaultState";
import type { AppState, CustomQuest } from "../types";
import { buildClaudeContext } from "./ai/context";
import { simulatedAdapter } from "./ai/simulated";
import type { AiAdapter } from "./ai/types";
import { questFromPlanGap, customQuestToQuest } from "./customQuests";
import { getMapFeatures } from "./mapFeatures";
import { askNextStepAi, suggestNextStep } from "./nextStep";
import { clearMyOkay, formatOkayTime, markMeOkay, networkReminder, okayRows, toggleMemberOkay } from "./okay";
import { placeFromCoords, placeFromName, planGapQuestId, planGaps } from "./plan";
import { buildPrintData, PHONE_ROWS } from "./printData";

const fullInventory = { water: 999, food: 999, cash: 99999, medicine: 999 };

describe("nästa steg efter en uppgift", () => {
  it("föreslår först den viktigaste bristen i hemberedskapen (vatten före mat, MCF)", () => {
    const step = suggestNextStep(defaultState);
    expect(step?.kind).toBe("gap");
    expect(step?.title.toLowerCase()).toContain("vatten");
    expect(step?.source).toContain("MCF");
    expect(step?.why.length).toBeGreaterThan(1);
  });

  it("hoppar över en brist vars uppgift redan är klar", () => {
    const step = suggestNextStep({ ...defaultState, completedQuestIds: ["analys-water"] });
    expect(step?.kind).toBe("gap");
    expect(step?.title.toLowerCase()).not.toContain("vatten");
  });

  it("går vidare till luckor i planen när förråden är klara, med källa och förklaring", () => {
    const step = suggestNextStep({ ...defaultState, inventory: fullInventory });
    expect(step?.kind).toBe("plan");
    expect(step?.questId).toMatch(/^plan-/);
    expect(step?.why.join(" ").length).toBeGreaterThan(20);
    expect(step?.source).toMatch(/AI-förslag|Ready Together|MCF/);
  });

  it("går vidare till rekommenderade uppdrag när planen också är klar", () => {
    const done = planGaps(defaultState.plan, []).map((g) => planGapQuestId(g.id));
    const step = suggestNextStep({ ...defaultState, inventory: fullInventory, completedQuestIds: done });
    expect(step?.kind).toBe("quest");
    expect(step?.source).toMatch(/MCF|Nära/);
  });

  it("claude-läget: valfritt chattanrop med skill null, och null vid fel eller i simulerat läge", async () => {
    let seen: { skill?: string | null; question: string } | null = null;
    const claude: AiAdapter = {
      ...simulatedAdapter,
      mode: "claude",
      chat: async (req) => {
        seen = { skill: req.skill, question: req.question };
        return { text: "Fyll på vatten. (MCF, Vatten)", sources: [{ label: "MCF · Vatten" }], proposals: [], origin: "ai" };
      },
    };
    const r = await askNextStepAi(claude, defaultState, "Fyll på vattenförrådet");
    expect(r?.text).toContain("vatten");
    expect(seen).toMatchObject({ skill: null });
    expect((seen as unknown as { question: string }).question).toContain("Fyll på vattenförrådet");

    const failing: AiAdapter = { ...claude, chat: async () => { throw new Error("nere"); } };
    expect(await askNextStepAi(failing, defaultState, "x")).toBeNull();
    expect(await askNextStepAi(simulatedAdapter, defaultState, "x")).toBeNull();
  });
});

describe("utskriftsdata", () => {
  it("hittar inte på telefonnummer: bara 112 och det gruppen själv har skrivit", () => {
    const d = buildPrintData(defaultState);
    expect(d.emergency.number).toBe("112");
    expect(d.phones.map((p) => p.label)).toEqual(["Familj", "Anhöriga", "Grannar", "Sjukhus", "Kommun", "Räddningstjänst", "Elbolag"]);
    expect(d.phones.every((p) => p.phone === "" && p.name === "")).toBe(true);
    expect(JSON.stringify([d.phones, d.planLines, d.meetingPlace, d.backupPlace])).not.toMatch(/\d{3,}/);
  });

  it("tar med det gruppen fyllt i, och bara det", () => {
    const state: AppState = {
      ...defaultState,
      phoneBook: { familj: { name: "Mamma", phone: "070-111 22 33" } },
      plan: {
        ...emptyPlan,
        shelterAgreement: "Vid flyglarm går vi var och en till närmaste skydd. Vi letar inte efter varandra.",
        contacts: [{ who: "Anna", contacts: "Erik", when: "varje kväll kl. 18" }],
        meetingPlace: placeFromName("Gården"),
        backupPlace: { name: "Torget" },
        papersLocation: "I lådan i hallen",
        responsibilities: [{ person: "Erik", task: "radio" }],
      },
    };
    const d = buildPrintData(state);
    expect(d.phones.find((p) => p.id === "familj")).toMatchObject({ name: "Mamma", phone: "070-111 22 33" });
    expect(d.phones.filter((p) => p.phone).length).toBe(1);
    expect(d.meetingPlace).toBe("Gården");
    expect(d.backupPlace).toBe("Torget");
    const text = d.planLines.map((l) => `${l.label}: ${l.text}`).join("\n");
    expect(text).toContain("Anna hör av sig till Erik, varje kväll kl. 18");
    expect(text).toContain("Erik: radio");
    expect(text).toContain("I lådan i hallen");
    expect(d.planLines[0].label).toBe("MCF");
    expect(d.undecided).toEqual(expect.arrayContaining(["Så säger vi att vi är okej", "Om mobilnätet inte fungerar"]));
    expect(d.undecided).not.toContain("Vem hör av sig till vem");
    expect(d.shelters.length).toBeGreaterThan(0);
    expect(d.reasonForPaper).toContain("Mobilnät och internet kan sluta fungera");
  });

  it("de gamla anteckningarna följer med, men inte tomma mallen", () => {
    expect(buildPrintData(defaultState).notes).toBe("");
    expect(buildPrintData({ ...defaultState, householdPlan: "Vi ses vid Torget" }).notes).toBe("Vi ses vid Torget");
  });

  it("raderna följer MCF:s lista", () => {
    expect(PHONE_ROWS).toHaveLength(7);
  });
});

describe("Claude-kontexten", () => {
  const state: AppState = {
    ...defaultState,
    phoneBook: { familj: { name: "Mamma", phone: "070-1234567" } },
    plan: { ...emptyPlan, meetingPlace: placeFromName("Gården"), backupPlace: { name: "Torget" }, okayHow: "Knappen" },
  };

  it("skickar aldrig telefonnummer och tar med planens mötesplatser och skydd", () => {
    const c = buildClaudeContext(state, "gruppplan");
    const text = JSON.stringify(c);
    expect(text).not.toContain("1234567");
    expect(text).not.toContain("Mamma");
    const plan = c.plan as Record<string, unknown>;
    expect(plan.motesplats).toBe("Gården");
    expect(plan.reservmotesplats).toBe("Torget");
    const map = c.map as { motesplatser: { typ: string; namn: string; lat?: number }[]; narmaste_skydd: unknown[] };
    expect(map.motesplatser.map((m) => m.namn)).toEqual(["Gården", "Torget"]);
    // Koordinater skickas aldrig för mötesplatser, bara typ och namn.
    expect(map.motesplatser[0]).toEqual({ typ: "mötesplats", namn: "Gården" });
    expect(map.motesplatser[1]).toEqual({ typ: "reservmötesplats", namn: "Torget" });
    expect(text).not.toMatch(/"lat"|"lng"/);
    expect(map.narmaste_skydd.length).toBeGreaterThan(0);
  });

  it("utan plan skickas ingen plan, och intervjun får varken plan eller karta", () => {
    expect(buildClaudeContext(defaultState, "krisovning").plan).toBeNull();
    const intervju = buildClaudeContext(state, "intervju-profil");
    expect(intervju.plan).toBeNull();
    expect(intervju.map).toBeNull();
  });
});

describe("kartan och uppgifter från plan, AI och övning", () => {
  const meetingQuest: CustomQuest = {
    id: "ai-plan-meeting",
    title: "Välj mötesplats",
    description: "",
    why: "",
    category: "Kunskap och planering",
    source: "AI-förslag",
    origin: "ai",
    linkedGap: "plan-meeting",
    mapPlace: "meeting",
  };

  it("visar mötesplats och reservmötesplats som markörer, och bara de som har en punkt", () => {
    const state: AppState = { ...defaultState, plan: { ...emptyPlan, meetingPlace: placeFromName("Gården"), backupPlace: { name: "Torget" } } };
    const features = getMapFeatures(state);
    const meeting = features.find((f) => f.id === "plan-meeting");
    expect(meeting).toMatchObject({ kind: "meeting", layer: "gathering" });
    expect(meeting?.title).toContain("Gården");
    expect(features.some((f) => f.id === "plan-backup")).toBe(false);
    const withBackup = getMapFeatures({ ...state, plan: { ...state.plan, backupPlace: placeFromName("Föreningslokalen") } });
    expect(withBackup.find((f) => f.id === "plan-backup")?.kind).toBe("backup");
  });

  it("en mötesplats vald på den riktiga kartan ritas inte på demokartan", () => {
    const real = placeFromCoords(57.7, 11.95, "Vid ån");
    const state: AppState = { ...defaultState, plan: { ...emptyPlan, meetingPlace: real, backupPlace: { ...real, placeId: "finns-inte" } } };
    const ids = getMapFeatures(state).map((f) => f.id);
    expect(ids).not.toContain("plan-meeting");
    expect(ids).not.toContain("plan-backup");
  });

  it("listar uppgifter som gäller platsen i markörens ruta", () => {
    const state: AppState = {
      ...defaultState,
      customQuests: [meetingQuest],
      plan: { ...emptyPlan, meetingPlace: placeFromName("Gården") },
    };
    expect(getMapFeatures(state).find((f) => f.id === "plan-meeting")?.lines).toEqual(["Att göra: Välj mötesplats"]);
    const done = getMapFeatures({ ...state, completedQuestIds: [meetingQuest.id] });
    expect(done.find((f) => f.id === "plan-meeting")?.lines).toEqual(["Klar: Välj mötesplats"]);
  });

  it("en uppgift om skydd markerar närmaste skyddsrum, som uppdraget Skyddsrum gör", () => {
    const before = getMapFeatures(defaultState).filter((f) => f.kind === "shelter" && f.highlighted);
    expect(before).toHaveLength(0);
    const quest: CustomQuest = { ...meetingQuest, id: "ai-plan-shelter", title: "Ta reda på närmaste skyddsrum", mapPlace: "shelter", linkedGap: "plan-shelter" };
    const after = getMapFeatures({ ...defaultState, customQuests: [quest] }).filter((f) => f.kind === "shelter" && f.highlighted);
    expect(after.length).toBeGreaterThan(0);
    expect(after[0].note).toContain("Närmast");
    expect(after[0].lines).toEqual(["Att göra: Ta reda på närmaste skyddsrum"]);
  });

  it("uppgift från en lucka i planen får kartinfo och rätt källa", () => {
    const gap = planGaps(emptyPlan).find((g) => g.id === "backup");
    expect(gap).toBeDefined();
    const q = questFromPlanGap(gap!);
    expect(q).toMatchObject({ id: "plan-backup", mapPlace: "backup", source: "Ready Together", origin: "rules", linkedGap: "plan-backup" });
    const shown = customQuestToQuest(q);
    expect(shown.mapEffect).toContain("reservmötesplats");
    expect(shown.generated?.source).toBe("Ready Together");
  });
});

describe("Jag är okej", () => {
  const now = new Date("2026-12-14T14:32:00");
  const state: AppState = { ...defaultState, profile: { ...defaultState.profile, members: [{ id: "a", name: "Anna", places: [] }] } };

  it("sätter och tar bort min status med tid", () => {
    const s = markMeOkay(state, now);
    expect(s.okay.me).toBe(now.toISOString());
    expect(clearMyOkay(s).okay.me).toBeNull();
    expect(formatOkayTime(now.toISOString(), now)).toBe("idag kl. 14:32");
    expect(formatOkayTime("skräp")).toBe("okänd tid");
  });

  it("visar gruppens medlemmar (demodata) och låter demostatus växlas för hand", () => {
    expect(okayRows(state).map((r) => [r.name, r.at])).toEqual([["Du", null], ["Anna", null]]);
    const on = toggleMemberOkay(state, "a", now);
    expect(okayRows(on)[1].at).toBe(now.toISOString());
    expect(okayRows(toggleMemberOkay(on, "a", now))[1].at).toBeNull();
  });

  it("påminner om planen för när mobilnätet inte fungerar", () => {
    expect(networkReminder(state)).toMatchObject({ hasPlan: false });
    expect(networkReminder(state).text).toContain("Mobilnät och internet kan sluta fungera");
    const withPlan = { ...state, plan: { ...emptyPlan, networkDown: "Vi lyssnar på radio" } };
    expect(networkReminder(withPlan)).toEqual({ hasPlan: true, text: "Er plan om mobilnätet inte fungerar: Vi lyssnar på radio" });
  });
});
