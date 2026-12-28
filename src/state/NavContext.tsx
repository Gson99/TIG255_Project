import { createContext, useContext } from "react";
import type { TabId } from "../components/BottomNav";
import type { SubTab } from "../pages/PreparednessPage";

/** Go to a main tab, and on Min beredskap to a sub-tab (from tips and other shortcuts). */
export type GoTo = (tab: TabId, sub?: SubTab) => void;

export const NavContext = createContext<GoTo | null>(null);

/** The app's navigation, or null outside the app (tests). */
export function useGoTo(): GoTo | null {
  return useContext(NavContext);
}
