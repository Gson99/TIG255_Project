import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AppearancePage from "../pages/AppearancePage";
import { AppearanceProvider } from "../state/AppearanceContext";
import { appearanceAttributes, DEFAULT_APPEARANCE, parseAppearance, resolveDark } from "./appearance";

describe("utseende", () => {
  it("trasiga eller okända sparade värden blir standard", () => {
    expect(parseAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance({ theme: "lila", accent: 3, textSize: "jätte", highContrast: "ja" })).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance({ theme: "morkt", accent: "hav", textSize: "stor", highContrast: true, reduceMotion: true, showHouse: false })).toEqual({
      theme: "morkt",
      accent: "hav",
      textSize: "stor",
      highContrast: true,
      reduceMotion: true,
      showHouse: false,
    });
  });

  it("hemmet visas som standard, även med gamla sparade inställningar", () => {
    expect(parseAppearance({ theme: "morkt" }).showHouse).toBe(true);
    expect(parseAppearance({ showHouse: false }).showHouse).toBe(false);
  });

  it("mörkt läge: valt, eller som enheten", () => {
    expect(resolveDark("morkt", false)).toBe(true);
    expect(resolveDark("ljust", true)).toBe(false);
    expect(resolveDark("system", true)).toBe(true);
    expect(resolveDark("system", false)).toBe(false);
  });

  it("attributen på <html> följer valen", () => {
    expect(appearanceAttributes({ ...DEFAULT_APPEARANCE, theme: "system", accent: "ljung", textSize: "storst", highContrast: true }, true)).toEqual({
      "data-theme": "dark",
      "data-accent": "ljung",
      "data-text": "storst",
      "data-contrast": "high",
      "data-motion": "normal",
    });
  });

  it("sidan Utseende visar alla val och markerar det sparade", () => {
    const saved = { ...DEFAULT_APPEARANCE, theme: "morkt", accent: "terrakotta" };
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(saved), setItem: () => {}, removeItem: () => {}, length: 0, key: () => null });
    const out = renderToString(h(AppearanceProvider, null, h(AppearancePage)));
    for (const text of ["Ljust", "Mörkt", "Som enheten", "Skog", "Hav", "Ljung", "Terrakotta", "Textstorlek", "Hög kontrast", "Minska rörelser", "Visa hemmet på Översikt", "Återställ utseendet"]) {
      expect(out).toContain(text);
    }
    expect(out).toMatch(/aria-checked="true"[^>]*>.*?Mörkt/);
    expect(out).toMatch(/aria-checked="true"[^>]*>.*?Terrakotta/);
    vi.unstubAllGlobals();
  });
});
