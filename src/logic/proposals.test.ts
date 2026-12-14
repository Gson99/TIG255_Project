import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import { applyProposal, normalizeProposals, previewProposal } from "./proposals";
import { giveConsent } from "./profile";
import type { AiProposal } from "./ai/types";

const profilForslag: AiProposal = {
  id: "forslag-1",
  tool: "uppdatera_profil",
  input: { andringar: { hushall: { antal_vuxna: 2 }, medlemmar: [{ namn: "Anna", alder: "35" }] } },
};
const questForslag: AiProposal = {
  id: "forslag-2",
  tool: "skapa_quest",
  input: { titel: "Skaffa vevradio", beskrivning: "För information vid strömavbrott.", kalla: "MCF", kopplad_brist: "radio" },
};

describe("normalizeProposals", () => {
  it("behåller backendens format och släpper trasiga", () => {
    const out = normalizeProposals([profilForslag, { id: 1, tool: "skapa_quest", input: {} }, { id: "x", tool: "annat", input: {} }, { id: "y", tool: "skapa_quest" }, "text", null]);
    expect(out).toEqual([profilForslag]);
    expect(normalizeProposals(undefined)).toEqual([]);
  });
});

describe("applyProposal", () => {
  it("uppdatera_profil slår ihop ändringarna i profilen", () => {
    const r = applyProposal(defaultState, profilForslag);
    expect(r.state.household.adults).toBe(2);
    expect(r.state.profile.members[0]).toMatchObject({ name: "Anna", ageGroup: "vuxen" });
    expect(r.lines.length).toBe(2);
    expect(defaultState.profile.members).toEqual([]); // originalet är orört
  });

  it("skapa_quest lägger till en AI-uppgift med kalla och kopplad brist, en gång", () => {
    const once = applyProposal(defaultState, questForslag);
    expect(once.state.customQuests).toHaveLength(1);
    expect(once.state.customQuests[0]).toMatchObject({ title: "Skaffa vevradio", source: "MCF", origin: "ai", linkedGap: "radio" });
    const twice = applyProposal(once.state, questForslag);
    expect(twice.state.customQuests).toHaveLength(1);
    expect(twice.ignored[0]).toContain("finns redan");
  });

  it("ofullständigt skapa_quest och tomma planändringar ändrar inget", () => {
    const bad: AiProposal = { id: "f", tool: "skapa_quest", input: { titel: "" } };
    expect(applyProposal(defaultState, bad).state).toBe(defaultState);
    const plan: AiProposal = { id: "p", tool: "uppdatera_plan", input: { andringar: { okand: "x", motesplats: "" } } };
    expect(applyProposal(defaultState, plan).state).toBe(defaultState);
  });
});

describe("previewProposal", () => {
  it("visar vad som ändras utan att ändra något", () => {
    const p = previewProposal(defaultState, profilForslag);
    expect(p.canApply).toBe(true);
    expect(p.title).toBe("Ändringar i er profil");
  });

  it("säger till när känslig info utelämnas utan samtycke, och tar med den med samtycke", () => {
    const känsligt: AiProposal = { id: "k", tool: "uppdatera_profil", input: { andringar: { hushall: { receptbelagd_medicin: "ja" } } } };
    const utan = previewProposal(defaultState, känsligt);
    expect(utan.canApply).toBe(false);
    expect(utan.ignored[0]).toContain("samtycke");
    expect(previewProposal(giveConsent(defaultState), känsligt).canApply).toBe(true);
  });
});
