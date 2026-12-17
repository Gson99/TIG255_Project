// Gemensamt för persona-skripten: var appen finns, var bilder sparas och hur webbläsaren startas.
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import fs from "node:fs";

/** Appens adress. Vite väljer 5174 om 5173 är upptagen; sätt då APP_URL. */
export const APP_URL = process.env.APP_URL ?? "http://localhost:5173/";

/** Utdatamapp (ignoreras av git). */
export const OUT_DIR = fileURLToPath(new URL("./out/", import.meta.url));
fs.mkdirSync(OUT_DIR, { recursive: true });

/**
 * Startar en installerad webbläsare. Edge finns på alla Windows-datorer, Chrome på många andra.
 * Sätt BROWSER_CHANNEL för att välja själv, eller kör `npx playwright-core install chromium` om ingen finns.
 */
export async function launchBrowser() {
  const channels = process.env.BROWSER_CHANNEL ? [process.env.BROWSER_CHANNEL] : ["msedge", "chrome", undefined];
  let last;
  for (const channel of channels) {
    try {
      return await chromium.launch(channel ? { channel } : {});
    } catch (e) {
      last = e;
    }
  }
  throw new Error(
    `Hittade ingen webbläsare (provade ${channels.map((c) => c ?? "chromium").join(", ")}). ` +
      `Installera Edge/Chrome eller kör: npx playwright-core install chromium\n${last?.message.split("\n")[0]}`,
  );
}

/** Mobilstorlek, svenska och en fast position i Göteborg (samma som appens demodata). */
export const MOBILE = {
  viewport: { width: 400, height: 860 },
  locale: "sv-SE",
  geolocation: { latitude: 57.7, longitude: 11.97 },
  permissions: ["geolocation"],
};
