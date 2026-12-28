import { describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { AppStateProvider } from "./state/AppStateContext";
import { AiProvider } from "./state/AiContext";
import PreparednessPage, { type SubTab } from "./pages/PreparednessPage";
import GuidePage from "./pages/GuidePage";
import { defaultState } from "./state/defaultState";

function html(saved: unknown, initialTab?: SubTab) {
  vi.stubGlobal("localStorage", { getItem: () => (saved ? JSON.stringify(saved) : null), setItem: () => {}, removeItem: () => {}, length: 0, key: () => null });
  return renderToString(
    h(AppStateProvider, null, h(AiProvider, null, h(PreparednessPage, { onOpenPrint: () => {}, initialTab }), h(GuidePage))),
  );
}

describe("smoke", () => {
  it("renderar tomt läge", () => {
    const out = html(null);
    expect(out).toContain("Kom igång");
    expect(out).toContain("Radera all data");
    expect(out).not.toContain("Viktigast just nu");
    // Underflikarna finns, och bara översikten visas från början.
    for (const label of ["Översikt", "Hushåll", "Analys", "Uppdrag", "Plan och övning"]) expect(out).toContain(label);
    expect(out).not.toContain("Hushållets mål");
  });

  it("varje underflik visar sitt innehåll", () => {
    expect(html(null, "hushall")).toContain("Hushållets mål");
    expect(html(null, "analys")).toContain("Bostadsanalys");
    expect(html(null, "uppdrag")).toContain("Framsteg");
    expect(html(null, "plan")).toContain("Öva en kris");
  });
  it("renderar gammalt v1-läge", () => {
    expect(html({ ...defaultState, version: 1, profile: undefined, consent: undefined, customQuests: undefined }, "hushall")).toMatch(/Vårt hushåll|Mitt hushåll/);
  });
  it("renderar efter intervju med uppgifter", () => {
    const saved = {
      ...defaultState,
      profile: { ...defaultState.profile, interviewDone: true, answered: ["vuxna"], members: [{ id: "a", name: "Anna", places: [] }] },
      customQuests: [{ id: "analys-water", title: "Fyll på vattenförrådet", description: "x", why: "y", category: "Vatten", source: "MCF", origin: "rules", linkedGap: "water", targetId: "water" }],
    };
    const out = html(saved);
    expect(out).toContain("Viktigast just nu");
    expect(out).toContain("Varför?");
    expect(html(saved, "uppdrag")).toContain("Uppgifter från analysen");
    expect(html(saved, "uppdrag")).toContain("Officiellt råd från MCF");
  });
});
