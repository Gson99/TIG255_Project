// Central place for numbers and settings that are easy to change.

/** Map start position (fictional neighbourhood "Kvarteret Linden"). */
export const MAP_CENTER: [number, number] = [57.6985, 11.953];
export const MAP_ZOOM = 15;

/** LocalStorage key for persisted app state. */
export const STORAGE_KEY = "nara-state-v1";

/**
 * Household target figures (spec section 5.1).
 * Sources: MCF (water, food), Riksbanken via MCF (cash), Socialstyrelsen via MCF (medicine).
 */
export const TARGETS = {
  water: {
    litersPerPersonPerDayMin: 3,
    litersPerPersonPerDayMax: 5,
    days: 7,
    extraFactorMax: 1.3, // room for pets and special needs
  },
  food: { baseDays: 7, maxDays: 14 },
  cash: { perAdult: 1000, perAdultMin: 500, perAdultMax: 3000 },
  medicine: { baseDays: 30, maxDays: 90 },
};

/** Local AI (Ollama). Start Ollama with OLLAMA_ORIGINS allowing the dev server origin (see README). */
export const OLLAMA_URL = "http://localhost:11434";
/** Preferred model. If it is not installed, the first installed model is used instead. */
export const OLLAMA_MODEL = "llama3.2:3b";
/** Timeout for the availability check on load. */
export const OLLAMA_CHECK_TIMEOUT_MS = 2000;
/** Timeout for a chat answer or suggestion (local models can be slow). */
export const OLLAMA_ANSWER_TIMEOUT_MS = 120000;
/** Streaming guide answers: abort if no new text arrives for this long. */
export const OLLAMA_STREAM_IDLE_TIMEOUT_MS = 60000;

/**
 * Shelters (MCF open data). A usual place with no shelter within this many metres (straight line) is pointed out.
 * The same value is used by the proactive tips.
 */
export const SHELTER_NEAR_RADIUS_METERS = 500;
/** Margin around the group's places when shelters are fetched, so that the nearest one is not cut off. */
export const SHELTER_BBOX_MARGIN_METERS = 1500;
/** Timeout for our own backend /api/shelters before the browser asks MCF directly. */
export const SHELTER_BACKEND_TIMEOUT_MS = 12000;
