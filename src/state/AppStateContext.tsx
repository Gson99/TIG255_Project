// One shared app state for all tabs, persisted to LocalStorage.
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AppState, Household, TargetId, TargetOverride, UserResource } from "../types";
import { defaultState } from "./defaultState";
import { clearAllStoredData, loadState, saveState } from "./storage";

type AppActions = {
  updateHousehold: (patch: Partial<Household>) => void;
  setDayLocation: (id: string | null) => void;
  setTargetOverride: (id: TargetId, override: TargetOverride | null) => void;
  setInventory: (id: TargetId, value: number | null) => void;
  setPlan: (text: string) => void;
  toggleQuest: (id: string) => void;
  toggleCompetency: (id: string) => void;
  addResource: (resource: Omit<UserResource, "id">) => void;
  removeResource: (id: string) => void;
  resetDemo: () => void;
  /** Changes the whole state with a pure function (see src/logic/profile.ts, interview.ts, proposals.ts). */
  update: (fn: (s: AppState) => AppState) => void;
  /** Deletes everything the app has saved in this browser and reloads (spec section 9). */
  deleteAllData: () => void;
};

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `r-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

type AppContextValue = { state: AppState } & AppActions;

const AppContext = createContext<AppContextValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(loadState);

  // After "Radera all data" nothing may be written again before the page reloads.
  const wiping = useRef(false);
  useEffect(() => {
    if (!wiping.current) saveState(state);
  }, [state]);

  const actions: AppActions = {
    updateHousehold: (patch) =>
      setState((s) => ({ ...s, household: { ...s.household, ...patch } })),

    setDayLocation: (id) => setState((s) => ({ ...s, dayLocationId: id })),

    setTargetOverride: (id, override) =>
      setState((s) => {
        const next = { ...s.targetOverrides };
        if (override) next[id] = override;
        else delete next[id];
        return { ...s, targetOverrides: next };
      }),

    setInventory: (id, value) =>
      setState((s) => {
        const next = { ...s.inventory };
        if (value === null || Number.isNaN(value)) delete next[id];
        else next[id] = Math.max(0, value);
        return { ...s, inventory: next };
      }),

    setPlan: (text) => setState((s) => ({ ...s, householdPlan: text })),

    // Adds or removes the id. Using a filter/Set means duplicates can never occur.
    toggleQuest: (id) =>
      setState((s) => {
        const done = new Set(s.completedQuestIds);
        if (done.has(id)) done.delete(id);
        else done.add(id);
        return { ...s, completedQuestIds: [...done] };
      }),

    toggleCompetency: (id) =>
      setState((s) => {
        const shared = new Set(s.sharedCompetencyIds);
        if (shared.has(id)) shared.delete(id);
        else shared.add(id);
        return { ...s, sharedCompetencyIds: [...shared] };
      }),

    addResource: (resource) =>
      setState((s) => ({ ...s, sharedResources: [...s.sharedResources, { ...resource, id: newId() }] })),

    removeResource: (id) =>
      setState((s) => ({ ...s, sharedResources: s.sharedResources.filter((r) => r.id !== id) })),

    resetDemo: () => setState(defaultState),

    update: (fn) => setState(fn),

    deleteAllData: () => {
      wiping.current = true;
      clearAllStoredData();
      location.reload();
    },
  };

  return <AppContext.Provider value={{ state, ...actions }}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppStateProvider");
  return ctx;
}
