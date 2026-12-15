import { describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { AppStateProvider } from "./state/AppStateContext";
import { AiProvider } from "./state/AiContext";
import CommunityPage from "./pages/CommunityPage";
import PrintPage from "./pages/PrintPage";
import PreparednessPage from "./pages/PreparednessPage";
import { defaultState } from "./state/defaultState";
import { placeFromName } from "./logic/plan";

function html(page: ReturnType<typeof h>, saved: unknown = null) {
  vi.stubGlobal("localStorage", { getItem: () => (saved ? JSON.stringify(saved) : null), setItem: () => {}, removeItem: () => {}, length: 0, key: () => null });
  return renderToString(h(AppStateProvider, null, h(AiProvider, null, page)));
}

const saved = {
  ...defaultState,
  profile: { ...defaultState.profile, members: [{ id: "a", name: "Anna", places: [] }] },
  plan: { ...defaultState.plan, meetingPlace: placeFromName("Gården"), contacts: [{ who: "Anna", contacts: "Erik", when: "kl. 18" }] },
  okay: { me: "2026-12-14T10:00:00.000Z", members: {} },
};

describe("sidor med gruppplan, Jag är okej, övning och utskrift", () => {
  it("Gemenskap visar inga påhittade grannar och säger att inget skickas", () => {
    const out = html(h(CommunityPage), saved);
    expect(out).toContain("Appen har ingen koppling till riktiga grannar");
    expect(out).not.toMatch(/simulerad|demodata|BRF Linden|Karin|Ahmed/i);
  });

  it("Min beredskap visar planen, luckorna och övningen", () => {
    const out = html(h(PreparednessPage, { onOpenPrint: () => {}, initialTab: "plan" }), saved);
    expect(out).toContain("Luckor i planen");
    expect(out).toContain("Öva en kris");
    expect(out).toContain("Flyglarm en vardag vid lunch");
    expect(out).toContain("Egna anteckningar");
  });

  it("Utskriften har telefonnummerfält, planen och skälet till papper", () => {
    const out = html(h(PrintPage, { onBack: () => {} }), saved);
    expect(out).toContain("112");
    expect(out).toContain("Räddningstjänst");
    expect(out).toContain("Anna hör av sig till Erik");
    expect(out).toContain("Mobilnät och internet kan sluta fungera");
    expect(out).toContain("Gården");
  });
});
