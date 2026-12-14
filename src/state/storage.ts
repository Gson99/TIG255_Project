// LocalStorage persistence. Only facts are stored (spec section 4).
import { STORAGE_KEY } from "../config";
import { AI_MODE_STORAGE_KEY } from "../logic/ai/modes";
import type { AppState } from "../types";
import { defaultState } from "./defaultState";
import { migrateState } from "./migrate";

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState;
    // Older versions are migrated; invalid data gives the default state (never a crash).
    return migrateState(JSON.parse(raw));
  } catch {
    return defaultState;
  }
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or blocked: the app still works for this session.
  }
}

/** Keys that belong to the app: "nara-state-*", "nara-ai-mode" and any other "nara-" key. */
export function isAppStorageKey(key: string): boolean {
  return key.startsWith("nara-") || key === STORAGE_KEY || key === AI_MODE_STORAGE_KEY;
}

/** Removes everything the app has saved in this browser (spec section 9). Returns the removed keys. */
export function clearAllStoredData(storage: Pick<Storage, "length" | "key" | "removeItem"> = localStorage): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key && isAppStorageKey(key)) keys.push(key);
  }
  keys.forEach((k) => storage.removeItem(k));
  return keys;
}
