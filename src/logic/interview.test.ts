import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import type { AppState } from "../types";
import { answerQuestion, finishInterview, getQuestions, interviewProgress, nextQuestion, parseNames, skipQuestion } from "./interview";
import { giveConsent, declineConsent } from "./profile";

const id = (s: AppState) => nextQuestion(s)?.id ?? null;

describe("intervjuflödet", () => {
  it("börjar med antal vuxna och går igenom frågorna i fast ordning", () => {
    let s = defaultState;
    expect(id(s)).toBe("vuxna");
    s = answerQuestion(s, "vuxna", 2);
    expect(s.household.adults).toBe(2);
    expect(id(s)).toBe("barn");
    s = answerQuestion(s, "barn", 1);
    expect(s.household.children).toBe(1);
    expect(id(s)).toBe("medlemmar");
  });

  it("skapar frågor per medlem när medlemmarna är angivna", () => {
    let s = answerQuestion(answerQuestion(answerQuestion(defaultState, "vuxna", 2), "barn", 0), "medlemmar", "Anna, Erik och morfar");
    expect(s.profile.members.map((m) => m.name)).toEqual(["Anna", "Erik", "morfar"]);
    const a = s.profile.members[0].id;
    expect(id(s)).toBe(`alder:${a}`);
    s = answerQuestion(s, `alder:${a}`, "vuxen");
    expect(s.profile.members[0].ageGroup).toBe("vuxen");
    expect(getQuestions(s).filter((q) => q.id.startsWith("plats:"))).toHaveLength(3);
  });

  it("Hoppa över markerar frågan som besvarad och sparar inget", () => {
    const s = skipQuestion(defaultState, "vuxna");
    expect(s.household.adults).toBe(defaultState.household.adults);
    expect(s.profile.skipped).toEqual(["vuxna"]);
    expect(id(s)).toBe("barn");
    expect(skipQuestion(s, "vuxna").profile.answered).toEqual(["vuxna"]);
  });

  it("hoppar över brunnsfrågan för lägenhet men ställer den för hus", () => {
    let s = defaultState;
    const upTo = (state: AppState) => {
      while (id(state) && !["brunn", "lager-vatten"].includes(id(state)!)) state = skipQuestion(state, id(state)!);
      return state;
    };
    expect(id(upTo(s))).toBe("lager-vatten");
    s = answerQuestion(defaultState, "bostad", "villa");
    expect(id(upTo(s))).toBe("brunn");
  });

  it("frågar om känsliga saker bara med samtycke och aldrig efter ett nej", () => {
    const base = answerQuestion(defaultState, "medlemmar", "Anna");
    const sensitive = (s: AppState) => getQuestions(s).find((q) => q.sensitive && id(s) === q.id);
    // Före första frågan om samtycke visas frågan (UI ber om samtycke först).
    let s = base;
    while (id(s) && !sensitive(s)) s = skipQuestion(s, id(s)!);
    expect(sensitive(s)?.id).toMatch(/^behov:/);
    const declined = declineConsent(s);
    expect(id(declined)).not.toMatch(/^behov:|^medicin/);
    const granted = giveConsent(s);
    expect(id(granted)).toMatch(/^behov:/);
  });

  it("sparar aldrig känsligt svar utan samtycke (behandlas som överhoppad)", () => {
    const s0 = answerQuestion(defaultState, "medlemmar", "Anna");
    const mid = s0.profile.members[0].id;
    const s = answerQuestion(s0, `behov:${mid}`, "Rörelsehinder");
    expect(s.profile.members[0].specialNeeds).toBeUndefined();
    expect(s.profile.skipped).toContain(`behov:${mid}`);
    const m = answerQuestion(defaultState, "medicin", true);
    expect(m.household.prescriptionMedicine).toBe(false);
  });

  it("medicinfrågor sparas med samtycke och notering ställs bara vid ja", () => {
    let s = giveConsent(defaultState);
    s = answerQuestion(s, "medicin", true);
    expect(s.household.prescriptionMedicine).toBe(true);
    s = answerQuestion(s, "medicin-notering", "Förråd för två veckor");
    expect(s.profile.medicineNote).toBe("Förråd för två veckor");
    const no = answerQuestion(giveConsent(defaultState), "medicin", false);
    expect(getQuestions(no).find((q) => q.id === "medicin-notering")).toBeDefined();
    expect(id(skipUntil(no, "dagplats"))).toBe("dagplats");
  });

  it("förrådsfrågorna fyller i förråd som analysen använder", () => {
    let s = answerQuestion(defaultState, "lager-vatten", 20);
    s = answerQuestion(s, "lager-mat", 3);
    s = answerQuestion(s, "lager-kontanter", 500);
    expect(s.inventory).toEqual({ water: 20, food: 3, cash: 500 });
  });

  it("platsfråga sparar typ och beskrivning för medlemmen", () => {
    const s0 = answerQuestion(defaultState, "medlemmar", "Anna");
    const mid = s0.profile.members[0].id;
    const s = answerQuestion(s0, `plats:${mid}`, { kind: "jobb", description: "Kontoret i centrum" });
    expect(s.profile.members[0].places).toEqual([{ kind: "jobb", description: "Kontoret i centrum" }]);
  });

  it("dagplats kopplas till befintlig dagplatslogik (dayLocationId)", () => {
    expect(answerQuestion(defaultState, "dagplats", "d-jobbet").dayLocationId).toBe("d-jobbet");
    expect(answerQuestion(defaultState, "dagplats", "").dayLocationId).toBeNull();
  });

  it("intervjun blir klar när inga frågor återstår, och går att avsluta tidigt", () => {
    let s = defaultState;
    expect(s.profile.interviewDone).toBe(false);
    while (id(s)) s = skipQuestion(s, id(s)!);
    expect(s.profile.interviewDone).toBe(true);
    expect(id(s)).toBeNull();
    expect(finishInterview(defaultState).profile.interviewDone).toBe(true);
    const p = interviewProgress(defaultState);
    expect(p.done).toBe(0);
    expect(p.total).toBeGreaterThan(10);
  });

  it("parseNames", () => {
    expect(parseNames(" Anna,Erik ; morfar och Lisa\n")).toEqual(["Anna", "Erik", "morfar", "Lisa"]);
  });
});

function skipUntil(s: AppState, target: string): AppState {
  let state = s;
  while (nextQuestion(state) && nextQuestion(state)!.id !== target) state = skipQuestion(state, nextQuestion(state)!.id);
  return state;
}
