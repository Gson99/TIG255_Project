import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import type { AppState, GroupMember } from "../types";
import { questFromProposalInput } from "./customQuests";
import { buildScenario, exerciseQuestInput, parseAiExercise, parseAiScenario, SCENARIO_LIST, scenarioFacit } from "./exercise";
import { getScenario, runAiExercise } from "./exerciseRunner";
import { noAiAdapter } from "./ai/chat";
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
    expect(s.origin).toBe("rules");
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

describe("övningsförslag", () => {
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

describe("AI:ns svar", () => {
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

  const serverAi = (structured: AiAdapter["structured"]): AiAdapter => ({ ...noAiAdapter, mode: "server", structured });

  it("utan AI används appens eget scenario (märkt som appens), men ingen påhittad analys", async () => {
    const s = await getScenario(noAiAdapter, withGroup, "flyglarm");
    expect(s.scenario?.origin).toBe("rules");
    expect(s.error).toMatch(/Ingen AI är ansluten/);
    expect(scenarioFacit("flyglarm")?.source).toBe("MCF – Hesa Fredrik");
    const r = await runAiExercise(noAiAdapter, withGroup, buildScenario("flyglarm", withGroup), "Vi går till skyddsrummet.");
    expect(r.analysis).toBeNull();
    expect(r.error).toMatch(/Ingen sådan AI är ansluten/);
  });

  it("AI-läge: giltigt svar används, ogiltigt svar eller fel ger ett felmeddelande (ingen reservanalys)", async () => {
    const good = await runAiExercise(serverAi(async () => ({ data: validAnalysis, sources: [{ label: "MCF · Skyddsrum" }] })), withGroup, buildScenario("flyglarm", withGroup), "svar");
    expect(good.analysis?.origin).toBe("ai");
    expect(good.sources).toHaveLength(1);

    const bad = await runAiExercise(serverAi(async () => ({ data: { x: 1 }, sources: [] })), withGroup, buildScenario("flyglarm", withGroup), "svar");
    expect(bad.analysis).toBeNull();
    expect(bad.error).toContain("fel format");

    const down = await runAiExercise(serverAi(async () => { throw new AiError("network", "nej"); }), withGroup, buildScenario("flyglarm", withGroup), "svar");
    expect(down.analysis).toBeNull();
    expect(down.error).toContain("AI:n hann inte svara");

    const sc = await getScenario(serverAi(async () => { throw new AiError("api_error", "nej"); }), withGroup, "vatten");
    // The exercise still works: the app's own scenario with the group's names.
    expect(sc.scenario?.origin).toBe("rules");
    expect(sc.error).toContain("appens egen version");
  });
});
