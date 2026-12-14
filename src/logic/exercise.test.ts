import { describe, expect, it } from "vitest";
import { defaultState, emptyPlan } from "../state/defaultState";
import type { AppState, GroupMember } from "../types";
import { questFromProposalInput } from "./customQuests";
import { analyzeAnswer, buildScenario, exerciseQuestInput, mentionsGoingOutToSearch, parseAiExercise, parseAiScenario, SCENARIO_LIST } from "./exercise";
import { getScenario, runAiExercise } from "./exerciseRunner";
import { simulatedAdapter } from "./ai/simulated";
import { AiError, type AiAdapter } from "./ai/types";

const members: GroupMember[] = [
  { id: "a", name: "Anna", places: [{ kind: "hem", description: "" }, { kind: "jobb", description: "Kontoret" }] },
  { id: "e", name: "Erik", places: [{ kind: "skola", description: "" }] },
  { id: "m", name: "morfar", places: [{ kind: "hem", description: "" }] },
];

const withGroup: AppState = { ...defaultState, profile: { ...defaultState.profile, members } };

describe("buildScenario", () => {
  it("flyglarm: MCF:s beskrivning av signalen och namn och platser från profilen", () => {
    const s = buildScenario("flyglarm", withGroup);
    expect(s.text).toContain("Flyglarmet går: korta signaler i 1 minut.");
    expect(s.text).toContain("Anna är på jobbet (Kontoret)");
    expect(s.text).toContain("Erik är i skolan");
    expect(s.text).toContain("morfar är hemma");
    expect(s.text).toContain("lunchtid en vardag");
    expect(s.hint).toBeUndefined();
    expect(s.sources[0].label).toContain("Hesa Fredrik");
    expect(s.origin).toBe("simulated");
  });

  it("utan medlemmar blir scenariot allmänt och ger ett tips om profilen", () => {
    const s = buildScenario("flyglarm", defaultState);
    expect(s.text).toContain("Ni är på olika platser.");
    expect(s.hint).toContain("profilen");
  });

  it("alla scenarier har text, en fråga och en källa", () => {
    for (const { id } of SCENARIO_LIST) {
      const s = buildScenario(id, withGroup);
      expect(s.text.length).toBeGreaterThan(20);
      expect(s.questions).toHaveLength(1);
      expect(s.sources.length).toBe(1);
      expect(JSON.stringify(s)).not.toMatch(/är (garanterat )?säker|blir säker/i);
    }
  });

  it("vatten och kort använder det gruppen skrivit in, och säger när uppgiften saknas", () => {
    expect(buildScenario("vatten", { ...defaultState, inventory: { water: 12 } }).text).toContain("12 liter");
    expect(buildScenario("vatten", defaultState).text).toContain("inte skrivit in");
    expect(buildScenario("kort", { ...defaultState, inventory: { cash: 500 } }).text).toContain("500 kr");
  });
});

describe("analyzeAnswer (enkel nyckelordsmatchning)", () => {
  it("flaggar risk när någon åker och hämtar barnen", () => {
    const a = analyzeAnswer("flyglarm", "Jag åker och hämtar barnen i skolan.", withGroup);
    expect(a.origin).toBe("rules");
    expect(a.risks.join(" ")).toContain("går ut för att leta");
    expect(a.risks.join(" ")).toContain("[MCF]");
    expect(a.newQuests.some((q) => q.linkedGap === "plan-agreement")).toBe(true);
  });

  it("flaggar inte risk när svaret säger att ingen letar, och räknar skydd som bra", () => {
    const a = analyzeAnswer("flyglarm", "Anna går till närmaste skyddsrum. Vi letar inte efter varandra. Erik går till skolans källare.", withGroup);
    expect(a.risks.join(" ")).not.toContain("går ut för att leta");
    expect(a.goodPlanned.join(" ")).toContain("skydd");
    expect(a.goodPlanned.join(" ")).toContain("inte letar efter varandra");
  });

  it("negationen känns igen både före och efter ordet", () => {
    expect(mentionsGoingOutToSearch("Jag letar efter dem")).toBe(true);
    expect(mentionsGoingOutToSearch("Vi letar inte efter varandra")).toBe(false);
    expect(mentionsGoingOutToSearch("Jag åker aldrig och hämtar någon")).toBe(false);
    expect(mentionsGoingOutToSearch("Vi hämtar inte barnen, de är i skolan")).toBe(false);
    expect(mentionsGoingOutToSearch("Jag går till skyddsrummet")).toBe(false);
  });

  it("flyglarm utan skydd i svaret ger risk, förslag och namn som saknas", () => {
    const a = analyzeAnswer("flyglarm", "Anna stannar på jobbet och väntar.", withGroup);
    expect(a.risks.join(" ")).toContain("nämner inte var någon tar skydd");
    expect(a.improvements.join(" ")).toContain("Du nämnde inte Erik");
    expect(a.newQuests.some((q) => q.linkedGap === "plan-shelter")).toBe(true);
  });

  it("jämför med planens luckor: kommunikation och mötesplats", () => {
    const a = analyzeAnswer("mobilnat", "Vi ringer varandra och skriver sms.", withGroup);
    expect(a.communicationProblems.join(" ")).toContain("fungerar mobilnät och internet inte");
    expect(a.communicationProblems.join(" ")).toContain("vem som hör av sig till vem");
    expect(a.communicationProblems.join(" ")).toContain("vad ni gör om mobilnätet");
    expect(a.newQuests.map((q) => q.linkedGap)).toEqual(expect.arrayContaining(["plan-contacts", "plan-network"]));
  });

  it("påminner inte om sådant som planen redan har", () => {
    const plan = {
      ...emptyPlan,
      okayHow: "Knappen",
      networkDown: "Radio",
      contacts: [{ who: "Anna", contacts: "Erik", when: "18" }],
      meetingPlace: { name: "Gården" },
      backupPlace: { name: "Torget" },
    };
    const a = analyzeAnswer("mobilnat", "Vi lyssnar på radio och ses på mötesplatsen klockan sex.", { ...withGroup, plan });
    expect(a.communicationProblems).toEqual([]);
    expect(a.goodPlanned.join(" ")).toContain("reservväg");
  });

  it("saknade resurser: vatten under målet och utrustning som inte är inskriven", () => {
    const low: AppState = { ...withGroup, inventory: { water: 5 } };
    const a = analyzeAnswer("vatten", "Vi dricker vatten ur dunkarna och kokar mer.", low);
    expect(a.missingResources.join(" ")).toContain("Ert vattenförråd (5 liter)");
    expect(a.newQuests.some((q) => q.linkedGap === "water")).toBe(true);
    const power = analyzeAnswer("stromavbrott", "Vi tar filtar och är i ett rum.", { ...withGroup, profile: { ...withGroup.profile, resources: "ficklampa, radio" } });
    expect(power.missingResources.join(" ")).toContain("stormkök");
    expect(power.missingResources.join(" ")).not.toContain("ficklampa");
    expect(power.goodPlanned.join(" ")).toContain("värme");
    const unknown = analyzeAnswer("stromavbrott", "Vi väntar.", withGroup);
    expect(unknown.missingResources.join(" ")).toContain("inte skrivit in vilken utrustning");
  });

  it("varnar för kamin när man sover och för matlagning inomhus (MCF)", () => {
    const a = analyzeAnswer("stromavbrott", "Vi har kaminen igång på natten medan vi sover och lagar mat med stormkök inne i köket.", withGroup);
    expect(a.risks.join(" ")).toContain("levande ljus när du sover");
    expect(a.risks.join(" ")).toContain("helst utomhus");
  });

  it("ett mycket kort svar ger uppmaning att skriva mer, och ingenting påstår att något är säkert", () => {
    const a = analyzeAnswer("kort", "Swish", defaultState);
    expect(a.improvements.join(" ")).toContain("mycket kort");
    for (const id of SCENARIO_LIST.map((s) => s.id)) {
      expect(JSON.stringify(analyzeAnswer(id, "Vi går till källaren och hämtar barnen.", withGroup))).not.toMatch(/är (garanterat )?säker|blir säker/i);
    }
  });

  it("förslagen blir uppgifter på kartan när de gäller reservmötesplats eller skydd", () => {
    const backup = questFromProposalInput(exerciseQuestInput({ title: "Välj en reservmötesplats", description: "x", source: "Ready Together", linkedGap: "plan-backup" }));
    expect(backup?.mapPlace).toBe("backup");
    const shelter = questFromProposalInput(exerciseQuestInput({ title: "Ta reda på närmaste skyddsrum", description: "x", source: "MCF", linkedGap: "plan-shelter" }));
    expect(shelter?.mapPlace).toBe("shelter");
    const water = questFromProposalInput(exerciseQuestInput({ title: "Fyll på", description: "x", source: "MCF", linkedGap: "water" }));
    expect(water?.mapPlace).toBeUndefined();
    expect(water?.targetId).toBe("water");
  });
});

describe("Claudes svar", () => {
  const validAnalysis = {
    bra_planerat: ["Skydd"],
    oplanerade_risker: ["Går ut"],
    saknade_resurser: [],
    kommunikationsproblem: [],
    forbattringar: ["Skriv ned"],
    nya_quests: [{ titel: "Bestäm tid", beskrivning: "Kl 18", kalla: "AI-förslag", kopplad_brist: "plan-contacts" }],
  };

  it("godkänner rätt format och avvisar fel format", () => {
    const a = parseAiExercise(validAnalysis);
    expect(a?.origin).toBe("ai");
    expect(a?.newQuests).toEqual([{ title: "Bestäm tid", description: "Kl 18", source: "AI-förslag", linkedGap: "plan-contacts" }]);
    expect(parseAiExercise({ ...validAnalysis, bra_planerat: "nej" })).toBeNull();
    expect(parseAiExercise({ ...validAnalysis, nya_quests: [{ titel: "x", beskrivning: "y", kalla: "Wikipedia", kopplad_brist: "" }] })).toBeNull();
    expect(parseAiExercise(undefined)).toBeNull();
    expect(parseAiScenario({ rubrik: "R", scenario: "S", fragor: ["F"] }, "flyglarm", [])?.origin).toBe("ai");
    expect(parseAiScenario({ rubrik: "R", scenario: "S" }, "flyglarm", [])).toBeNull();
  });

  const claude = (structured: AiAdapter["structured"]): AiAdapter => ({ ...simulatedAdapter, mode: "claude", structured });

  it("simulerat läge anropar inget och ger appens egna scenario och analys", async () => {
    const s = await getScenario(simulatedAdapter, withGroup, "flyglarm");
    expect(s.scenario.origin).toBe("simulated");
    expect(s.note).toBeUndefined();
    const r = await runAiExercise(simulatedAdapter, withGroup, s.scenario, "Vi går till skyddsrummet.");
    expect(r.analysis).toBeNull();
    expect(r.note).toBeUndefined();
  });

  it("claude-läge: giltigt svar används, ogiltigt eller fel ger fallback med svensk notis", async () => {
    const good = await runAiExercise(claude(async () => ({ data: validAnalysis, sources: [{ label: "MCF · Skyddsrum" }] })), withGroup, buildScenario("flyglarm", withGroup), "svar");
    expect(good.analysis?.origin).toBe("ai");
    expect(good.sources).toHaveLength(1);

    const bad = await runAiExercise(claude(async () => ({ data: { x: 1 }, sources: [] })), withGroup, buildScenario("flyglarm", withGroup), "svar");
    expect(bad.analysis).toBeNull();
    expect(bad.note).toContain("fel format");

    const down = await runAiExercise(claude(async () => { throw new AiError("network", "nej"); }), withGroup, buildScenario("flyglarm", withGroup), "svar");
    expect(down.analysis).toBeNull();
    expect(down.note).toContain("Claude kunde inte nås");

    const sc = await getScenario(claude(async () => { throw new AiError("api_error", "nej"); }), withGroup, "vatten");
    expect(sc.scenario.origin).toBe("simulated");
    expect(sc.note).toContain("Claude kunde inte nås");
  });
});
