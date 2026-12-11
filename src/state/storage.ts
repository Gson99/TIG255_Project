// LocalStorage persistence. Only facts are stored (spec section 4).
import { STORAGE_KEY } from "../config";
import type { AppState } from "../types";
import { defaultState } from "./defaultState";

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (parsed.version !== 1) return defaultState;
    // Merge with defaults so that fields added later always exist.
    return {
      ...defaultState,
      ...parsed,
      household: { ...defaultState.household, ...parsed.household },
    };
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
