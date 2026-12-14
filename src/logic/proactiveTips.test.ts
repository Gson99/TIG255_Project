import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import type { AppState, GroupMember } from "../types";
import type { PlaceShelterInfo } from "./groupShelters";
import { dismissTip, MAX_VISIBLE_TIPS, proactiveTips, restoreTips, tipsFor } from "./proactiveTips";
import { topGaps } from "./analysis";
import { planGapQuestId } from "./plan";

const members: GroupMember[] = [{ id: "a", name: "Anna", places: [] }, { id: "e", name: "Erik", places: [] }];
const interviewed: AppState = { ...defaultState, profile: { ...defaultState.profile, members, interviewDone: true } };
const ids = (s: AppState, info: PlaceShelterInfo[] | null = null) => proactiveTips(s, info).map((t) => t.id);

const place = { memberId: "a", memberName: "Anna", kind: "jobb" as const, kindLabel: "jobb", description: "Kontoret", lat: 57.7, lng: 11.97 };
const farAway: PlaceShelterInfo = { place, nearest: { shelter: { id: "1", lat: 57.8, lng: 12.1, capacity: 30, description: null, dataDate: null }, meters: 1800 }, missing: true };
const near: PlaceShelterInfo = { place, nearest: { shelter: { id: "1", lat: 57.7, lng: 11.97, capacity: 30, description: null, dataDate: null }, meters: 200 }, missing: false };

describe("proactiveTips", () => {
  it("ger inga tips utan intervju, plan eller klara uppdrag", () => {
    expect(proactiveTips(defaultState)).toEqual([]);
  });

  it("efter intervjun: de tre viktigaste bristerna (samma som TopGaps)", () => {
    const tip = proactiveTips(interviewed).find((t) => t.id === "top-gaps");
    expect(tip).toBeDefined();
    const gaps = topGaps(interviewed, 3);
    for (const g of gaps) expect(tip?.text).toContain(g.title);
    expect(tip?.where).toBe("beredskap");
    expect(tip?.actions[0]).toMatchObject({ kind: "scroll", targetId: "viktigast" });
  });

  it("utan intervju visas inget tips om bristerna", () => {
    expect(ids({ ...interviewed, profile: { ...interviewed.profile, interviewDone: false } })).not.toContain("top-gaps");
  });

  it("när en quest klaras: nästa steg, men inte samma sak två gånger", () => {
    const done: AppState = { ...defaultState, completedQuestIds: ["x"] };
    const next = proactiveTips(done).find((t) => t.id === "next-step");
    expect(next).toBeDefined();
    expect(next?.text).toContain("Nästa steg");
    // Interview done and the next step is the top gap: only the top-gaps tip is shown.
    expect(ids({ ...interviewed, completedQuestIds: ["x"] })).not.toContain("next-step");
  });

  it("karta: tips när en medlem saknar skyddsrum nära en plats, aldrig 'säker'", () => {
    const tips = proactiveTips(defaultState, [farAway, near]);
    const tip = tips.find((t) => t.id === "shelter-missing");
    expect(tip?.where).toBe("karta");
    expect(tip?.text).toContain("Anna, jobb");
    expect(tip?.label).toBe("MCF");
    expect(tip?.actions[0]).toMatchObject({ kind: "quest" });
    expect(JSON.stringify(tip)).not.toMatch(/är säker|garanterat|blir säker/i);
  });

  it("karta: inget tips när alla har skyddsrum nära, eller när inga skyddsdata finns", () => {
    expect(ids(defaultState, [near])).not.toContain("shelter-missing");
    expect(ids(defaultState, null)).not.toContain("shelter-missing");
    expect(ids(defaultState, [])).not.toContain("shelter-missing");
  });

  it("plan: påminner om reservmötesplats och om vem som hör av sig till vem", () => {
    const list = ids(interviewed);
    expect(list).toContain("plan-backup");
    expect(list).toContain("plan-contacts");
  });

  it("plan: ingen påminnelse om reservplats när den finns, eller när uppgiften är klar", () => {
    const withBackup: AppState = { ...interviewed, plan: { ...interviewed.plan, backupPlace: { name: "Skolan" }, meetingPlace: { name: "Torget" } } };
    expect(ids(withBackup)).not.toContain("plan-backup");
    expect(ids({ ...interviewed, completedQuestIds: [planGapQuestId("backup")] })).not.toContain("plan-backup");
  });

  it("varje tips har 'Varför?' med källa och minst en åtgärd", () => {
    const state: AppState = { ...interviewed, completedQuestIds: ["x"] };
    const tips = proactiveTips(state, [farAway]);
    expect(tips.length).toBeGreaterThanOrEqual(3);
    for (const t of tips) {
      expect(t.why.length).toBeGreaterThan(0);
      expect(t.why.every((w) => w.trim() !== "")).toBe(true);
      expect(t.source.trim()).not.toBe("");
      expect(["MCF", "Ready Together", "AI-förslag"]).toContain(t.label);
      expect(t.actions.length).toBeGreaterThan(0);
      expect(JSON.stringify(t)).not.toMatch(/Priority Services|Resilience Forum|Risk Register|rest centre/i);
    }
    const plan = tips.find((t) => t.id === "plan-backup");
    expect(plan?.label).toBe("Ready Together");
    expect(plan?.actions.map((a) => a.kind)).toEqual(["scroll", "quest"]);
  });

  it("avfärdade tips visas inte, och kan visas igen", () => {
    expect(ids(interviewed)).toContain("plan-backup");
    const dismissed = dismissTip(interviewed, "plan-backup");
    expect(dismissed.dismissedTips).toEqual(["plan-backup"]);
    expect(ids(dismissed)).not.toContain("plan-backup");
    expect(ids(dismissed)).toContain("plan-contacts");
    expect(dismissTip(dismissed, "plan-backup")).toBe(dismissed);
    expect(ids(restoreTips(dismissed))).toContain("plan-backup");
  });

  it("högst några tips visas samtidigt i en vy", () => {
    const state: AppState = { ...interviewed, completedQuestIds: ["x"] };
    const all = proactiveTips(state, [farAway]);
    const many = [...all, ...all.map((t) => ({ ...t, id: `${t.id}-2` }))];
    expect(MAX_VISIBLE_TIPS).toBe(3);
    expect(many.filter((t) => t.where === "beredskap").length).toBeGreaterThan(MAX_VISIBLE_TIPS);
    expect(tipsFor(many, "beredskap")).toHaveLength(MAX_VISIBLE_TIPS);
    expect(tipsFor(all, "beredskap").every((t) => t.where === "beredskap")).toBe(true);
    expect(tipsFor(all, "karta").map((t) => t.id)).toEqual(["shelter-missing"]);
    expect(tipsFor(all, "beredskap", 1)).toHaveLength(1);
  });

  it("det viktigaste kommer först", () => {
    const list = proactiveTips({ ...interviewed, completedQuestIds: ["x"] }, [farAway]).map((t) => t.id);
    expect(list[0]).toBe("top-gaps");
    expect(list.indexOf("shelter-missing")).toBeLessThan(list.indexOf("plan-backup"));
  });
});
