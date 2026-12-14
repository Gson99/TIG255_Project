import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chatWithFallback } from "./ai/fallback";
import { resolveMode, availableModes, type Availability } from "./ai/modes";
import { buildClaudeContext } from "./ai/context";
import { toAiProfile } from "./profile";
import { migrateState } from "../state/migrate";
import { defaultState } from "../state/defaultState";
import { loadState } from "../state/storage";
import { STORAGE_KEY } from "../config";
import { AiError, type AiAdapter, type AiRequest } from "./ai/types";
import type { AppState } from "../types";

const SENS = "SECRETNEED-xyz";
const MED = "MEDNOTE-xyz";

function sensitiveState(consent: boolean): AppState {
  return {
    ...defaultState,
    consent: { sensitive: consent, asked: true },
    household: { ...defaultState.household, prescriptionMedicine: true, adults: 2, children: 1 },
    inventory: { water: 10, food: 3, cash: 500, medicine: 7 },
    targetOverrides: { medicine: { value: 3 } as never },
    profile: {
      ...defaultState.profile,
      medicineNote: MED,
      members: [{ id: "1", name: "Anna", ageGroup: "äldre", specialNeeds: SENS, places: [{ kind: "hem", description: "Hemma" }] }],
    },
  };
}

describe("6. Samtyckesfilter", () => {
  it("toAiProfile utan samtycke saknar hälso-/medicin-/behovsfält", () => {
    const p = toAiProfile(sensitiveState(false));
    const json = JSON.stringify(p);
    expect(json).not.toContain(SENS);
    expect(json).not.toContain(MED);
    expect(json).not.toContain("sarskilda_behov");
    expect(json).not.toContain("receptbelagd_medicin");
    expect(json).not.toContain("medicin_notering");
    expect((p.resurser as Record<string, string>).medicin).toBeUndefined();
    expect(p.samtycke_kanslig_information).toBe(false);
  });
  it("toAiProfile med samtycke innehåller fälten", () => {
    const json = JSON.stringify(toAiProfile(sensitiveState(true)));
    expect(json).toContain(SENS);
    expect(json).toContain(MED);
    expect(json).toContain("receptbelagd_medicin");
  });
  it("buildClaudeContext utan samtycke läcker inget känsligt för någon skill", () => {
    for (const skill of [null, "intervju-profil", "hemberedskapsanalys", "gruppplan", "skydd-och-platser"]) {
      const json = JSON.stringify(buildClaudeContext(sensitiveState(false), skill));
      expect(json, `skill ${skill}`).not.toContain(SENS);
      expect(json).not.toContain(MED);
      expect(json).not.toContain("sarskilda_behov");
      expect(json).not.toContain("receptbelagd_medicin");
      expect(json).not.toMatch(/"medicin"/);
    }
  });
  it("buildClaudeContext med samtycke tar med behov", () => {
    expect(JSON.stringify(buildClaudeContext(sensitiveState(true), "gruppplan"))).toContain(SENS);
  });
});

const req = (state: AppState = defaultState): AiRequest => ({ question: "hur mycket vatten", history: [], state });
const failing = (e: unknown): AiAdapter => ({
  mode: "claude", label: "c", chat: async () => { throw e; }, structured: async () => null,
});

describe("6. Adapter-fallback", () => {
  it("claude no_key -> simulerat svar med notis", async () => {
    const a = await chatWithFallback(failing(new AiError("no_key", "saknas")), req(), () => {});
    expect(a.origin).toBe("simulated");
    expect(a.note).toMatch(/Claude kunde inte nås/);
    expect(a.text.length).toBeGreaterThan(0);
    expect(a.refusal).toBeUndefined();
  });
  it("network och okänt fel -> fallback", async () => {
    for (const e of [new AiError("network", "x"), new AiError("api_error", "x"), new Error("boom"), "str"]) {
      const a = await chatWithFallback(failing(e), req(), () => {});
      expect(a.origin).toBe("simulated");
      expect(a.note).toBeTruthy();
    }
  });
  it("refusal -> ingen fallback, backendens text visas", async () => {
    const a = await chatWithFallback(failing(new AiError("refusal", "Kan inte svara")), req(), () => {});
    expect(a.origin).toBe("ai");
    expect(a.refusal).toBe(true);
    expect(a.text).toBe("Kan inte svara");
    expect(a.note).toBeUndefined();
    expect(a.proposals).toEqual([]);
  });
  it("lyckat svar passerar oförändrat", async () => {
    const ok: AiAdapter = { ...failing(null), chat: async () => ({ text: "hej", sources: [], proposals: [], origin: "ai" }) };
    expect((await chatWithFallback(ok, req(), () => {})).text).toBe("hej");
  });
});

describe("6. resolveMode", () => {
  const av = (o: Partial<Availability>): Availability => ({ simulated: true, ollama: false, claude: false, artifact: false, ...o });
  it("otillgängligt läge -> simulated", () => {
    expect(resolveMode("claude", av({}))).toBe("simulated");
    expect(resolveMode("ollama", av({}))).toBe("simulated");
    expect(resolveMode("artifact", av({}))).toBe("simulated");
  });
  it("null -> simulated, tillgängligt läge behålls", () => {
    expect(resolveMode(null, av({ claude: true }))).toBe("simulated");
    expect(resolveMode("claude", av({ claude: true }))).toBe("claude");
  });
  it("availableModes har alltid simulated", () => {
    expect(availableModes(av({ simulated: false }))).toContain("simulated");
  });
});

describe("6. Migrering", () => {
  const v1 = {
    version: 1,
    household: { adults: 3, children: 2, housingType: "villa", pets: true, prescriptionMedicine: true, privateWell: false },
    inventory: { water: 5, medicine: 4 },
    householdPlan: "min plan",
    completedQuestIds: ["q1"],
    sharedCompetencyIds: [], sharedResources: [], targetOverrides: {}, dayLocationId: null,
  };
  it("v1 migreras till v2 med bevarad data, tom profil, inget samtycke", () => {
    const s = migrateState(v1);
    expect(s.version).toBe(2);
    expect(s.household.adults).toBe(3);
    expect(s.householdPlan).toBe("min plan");
    expect(s.completedQuestIds).toEqual(["q1"]);
    expect(s.consent.sensitive).toBe(false);
    expect(s.profile.members).toEqual([]);
    expect(s.customQuests).toEqual([]);
  });
  it("v1 med medicin ger ändå ingen medicin i AI-profilen (inget samtycke)", () => {
    const p = JSON.stringify(toAiProfile(migrateState(v1)));
    expect(p).not.toContain("receptbelagd_medicin");
    expect(p).not.toContain("medicin");
  });
  it("v2 med specialNeeds men utan samtycke rensas", () => {
    const s = migrateState({ ...sensitiveState(false) });
    expect(JSON.stringify(s)).not.toContain(SENS);
    expect(JSON.stringify(s)).not.toContain(MED);
  });
  const garbage: unknown[] = [null, undefined, 42, "str", [], {}, { version: 99 }, { version: 2, profile: 5, consent: "x", household: null, customQuests: "x" },
    { version: 2, profile: { members: [null, 1, { id: 1 }, { id: "a", name: "n", places: "x" }] }, customQuests: [null, { id: "a" }, { id: "a", title: "t", category: 5 }] },
    { version: 1, household: [] }];
  it("skräpdata kraschar inte och ger giltigt state", () => {
    for (const g of garbage) {
      const s = migrateState(g);
      expect(s.version).toBe(2);
      expect(Array.isArray(s.profile.members)).toBe(true);
      expect(Array.isArray(s.customQuests)).toBe(true);
      expect(() => toAiProfile(s)).not.toThrow();
      expect(() => buildClaudeContext(s, null)).not.toThrow();
    }
  });
  describe("loadState", () => {
    afterEach(() => vi.unstubAllGlobals());
    const stub = (v: string | null) => vi.stubGlobal("localStorage", { getItem: () => v });
    it("ogiltig JSON och skräp ger defaultState", () => {
      for (const v of ["{not json", "null", "123", '"x"', "[]", null]) {
        stub(v);
        expect(loadState().version).toBe(2);
      }
    });
    it("v1 i localStorage laddas", () => {
      stub(JSON.stringify(v1));
      expect(loadState().household.adults).toBe(3);
      expect(STORAGE_KEY).toBeTruthy();
    });
  });
});

describe("5. Säkerhet: src/", () => {
  function walk(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  }
  it("inget under src/ refererar API-nyckel, SDK eller process.env", () => {
    const root = path.resolve(__dirname, "..");
    const bad: string[] = [];
    for (const f of walk(root)) {
      if (f.endsWith(".verify.test.ts")) continue;
      if (!/\.(ts|tsx|js|jsx|css|html)$/.test(f)) continue;
      const t = fs.readFileSync(f, "utf8");
      for (const needle of ["ANTHROPIC_API_KEY", "@anthropic-ai/sdk", "process.env", "sk-ant"]) {
        if (t.includes(needle)) bad.push(`${path.relative(root, f)}: ${needle}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it("byggd dist/ innehåller inte ANTHROPIC_API_KEY eller sk-ant (kräver npm run build)", () => {
    const dist = path.resolve(__dirname, "../../dist");
    if (!fs.existsSync(dist)) throw new Error("dist/ saknas, kör npm run build först");
    const bad: string[] = [];
    for (const f of walk(dist)) {
      const t = fs.readFileSync(f, "latin1");
      for (const needle of ["ANTHROPIC_API_KEY", "sk-ant", "anthropic-ai"]) if (t.includes(needle)) bad.push(`${f}: ${needle}`);
    }
    expect(bad).toEqual([]);
  });
});
