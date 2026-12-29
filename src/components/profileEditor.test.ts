import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { STORAGE_KEY } from "../config";
import { AppStateProvider } from "../state/AppStateContext";
import { defaultState } from "../state/defaultState";
import type { AgeGroup, AppState, GroupMember } from "../types";
import ProfileEditor from "./ProfileEditor";

function render(members: GroupMember[], adults = 1, children = 0) {
  const saved: AppState = {
    ...defaultState,
    household: { ...defaultState.household, adults, children },
    profile: { ...defaultState.profile, members },
  };
  const values: Record<string, string> = { [STORAGE_KEY]: JSON.stringify(saved) };
  vi.stubGlobal("localStorage", { getItem: (key: string) => values[key] ?? null, setItem: () => {}, removeItem: () => {}, length: 0, key: () => null });
  return renderToString(h(AppStateProvider, null, h(ProfileEditor))).replace(/<!-- -->/g, "");
}

function person(id: string, ageGroup?: AgeGroup, elsewhere = false): GroupMember {
  return { id, name: id, places: [], ...(ageGroup ? { ageGroup } : {}), ...(elsewhere ? { livesElsewhere: true as const } : {}) };
}

/** Whether each member's "Bor i hushållet" box is ticked, in order. */
const boxes = (html: string) =>
  [...html.matchAll(/<input type="checkbox"([^>]*)\/><span>Bor i hushållet<\/span>/g)].map((m) => /\bchecked=""/.test(m[1]));

const HELP = "Välj åldersgrupp så räknas personen med i hushållet.";
const status = (html: string) => /<p role="status"[^>]*>(Hushållet räknas som[^<]*)<\/p>/.exec(html)?.[1];

afterEach(() => vi.unstubAllGlobals());

describe("ProfileEditor: medlemmar och hushållets storlek", () => {
  it("utan medlemmar: ingen kryssruta och ingen hjälptext, men statusraden finns", () => {
    const out = render([]);
    expect(boxes(out)).toEqual([]);
    expect(out).not.toContain(HELP);
    expect(status(out)).toBe("Hushållet räknas som 1 vuxen och 0 barn.");
  });

  it("kryssrutan är ikryssad för den som bor hemma och tom för den som bor annanstans", () => {
    expect(boxes(render([person("a", "vuxen"), person("morfar", "äldre", true), person("x")]))).toEqual([true, false, true]);
  });

  it("hjälptexten visas bara för den som bor hemma utan åldersgrupp", () => {
    expect(render([person("x")]).split(HELP)).toHaveLength(2);
    expect(render([person("x", undefined, true)])).not.toContain(HELP);
    for (const age of ["barn", "vuxen", "äldre"] as const) expect(render([person("a", age)])).not.toContain(HELP);
    expect(render([person("x"), person("y"), person("a", "barn")]).split(HELP)).toHaveLength(3);
  });

  it.each([
    [1, 0, "Hushållet räknas som 1 vuxen och 0 barn."],
    [1, 1, "Hushållet räknas som 1 vuxen och 1 barn."],
    [2, 0, "Hushållet räknas som 2 vuxna och 0 barn."],
    [10, 10, "Hushållet räknas som 10 vuxna och 10 barn."],
  ])("statusraden för %i vuxna och %i barn", (adults, children, text) => {
    expect(status(render([], adults, children))).toBe(text);
  });

  it("statusraden visar hushållets antal, inte antalet listade", () => {
    expect(status(render([person("a", "barn")], 2, 3))).toBe("Hushållet räknas som 2 vuxna och 3 barn.");
  });
});
