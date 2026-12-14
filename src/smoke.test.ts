import { describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { AppStateProvider } from "./state/AppStateContext";
import { AiProvider } from "./state/AiContext";
import PreparednessPage from "./pages/PreparednessPage";
import GuidePage from "./pages/GuidePage";
import { defaultState } from "./state/defaultState";

function html(saved: unknown) {
  vi.stubGlobal("localStorage", { getItem: () => (saved ? JSON.stringify(saved) : null), setItem: () => {}, removeItem: () => {}, length: 0, key: () => null });
  return renderToString(
    h(AppStateProvider, null, h(AiProvider, null, h(PreparednessPage, { onOpenPrint: () => {} }), h(GuidePage))),
  );
}

describe("smoke", () => {
  it("renderar tomt läge", () => {
    const out = html(null);
    expect(out).toContain("Kom igång");
    expect(out).toContain("Radera all data");
    expect(out).not.toContain("Viktigast just nu");
  });
  it("renderar gammalt v1-läge", () => {
    expect(html({ ...defaultState, version: 1, profile: undefined, consent: undefined, customQuests: undefined })).toContain("Vårt hushåll");
  });
  it("renderar efter intervju med uppgifter", () => {
    const out = html({
      ...defaultState,
      profile: { ...defaultState.profile, interviewDone: true, answered: ["vuxna"], members: [{ id: "a", name: "Anna", places: [] }] },
      customQuests: [{ id: "analys-water", title: "Fyll på vattenförrådet", description: "x", why: "y", category: "Vatten", source: "MCF", origin: "rules", linkedGap: "water", targetId: "water" }],
    });
    expect(out).toContain("Viktigast just nu");
    expect(out).toContain("Varför?");
    expect(out).toContain("Uppgifter från analysen");
    expect(out).toContain("Officiellt råd från MCF");
  });
});
