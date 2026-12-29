// Utseendet (tema, färg, textstorlek ...) som delat tillstånd. Sätts på <html> direkt vid ändring.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  applyAppearance,
  DEFAULT_APPEARANCE,
  loadAppearance,
  saveAppearance,
  watchSystemTheme,
  type Appearance,
} from "../logic/appearance";

type Value = {
  appearance: Appearance;
  setAppearance: (change: Partial<Appearance>) => void;
  resetAppearance: () => void;
};

const Ctx = createContext<Value | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [appearance, setState] = useState<Appearance>(loadAppearance);
  const ref = useRef(appearance);
  ref.current = appearance;

  useEffect(() => {
    applyAppearance(appearance);
    saveAppearance(appearance);
  }, [appearance]);

  useEffect(() => watchSystemTheme(() => ref.current), []);

  const value = useMemo<Value>(
    () => ({
      appearance,
      setAppearance: (change) => setState((a) => ({ ...a, ...change })),
      resetAppearance: () => setState(DEFAULT_APPEARANCE),
    }),
    [appearance],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppearance(): Value {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAppearance must be used inside AppearanceProvider");
  return ctx;
}

/** Om hemmet ska visas. Fungerar även utan provider (sidor som renderas för sig i tester). */
export function useShowHouse(): boolean {
  return useContext(Ctx)?.appearance.showHouse ?? DEFAULT_APPEARANCE.showHouse;
}
