import { useState } from "react";
import BottomNav, { type TabId } from "./components/BottomNav";
import MapPage from "./pages/MapPage";
import PreparednessPage, { type SubTab } from "./pages/PreparednessPage";
import { NavContext, type GoTo } from "./state/NavContext";
import CommunityPage from "./pages/CommunityPage";
import GuidePage from "./pages/GuidePage";
import PrintPage from "./pages/PrintPage";
import AppearancePage from "./pages/AppearancePage";
import { AppearanceProvider } from "./state/AppearanceContext";
import { AppStateProvider } from "./state/AppStateContext";
import { AiProvider } from "./state/AiContext";

// Optional start tab via URL hash, e.g. #beredskap (handy for demos and screenshots).
const HASH_TABS: Record<string, TabId> = {
  "#karta": "map",
  "#beredskap": "preparedness",
  "#gemenskap": "community",
  "#guide": "guide",
  "#utseende": "appearance",
};

export default function App() {
  const [tab, setTab] = useState<TabId>(() => HASH_TABS[location.hash] ?? "map");
  const [printOpen, setPrintOpen] = useState(() => location.hash === "#utskrift");
  // A tip can open a sub-tab of Min beredskap. The new key opens the page again on that sub-tab.
  const [prepSub, setPrepSub] = useState<SubTab | undefined>(undefined);
  const [prepKey, setPrepKey] = useState(0);
  const goTo: GoTo = (t, sub) => {
    setPrintOpen(false);
    if (sub) {
      setPrepSub(sub);
      setPrepKey((k) => k + 1);
    }
    setTab(t);
    document.querySelector("main")?.scrollTo({ top: 0 });
  };

  return (
    <AppearanceProvider>
    <AppStateProvider>
      <AiProvider>
      <NavContext.Provider value={goTo}>
      {/* Mobile-first: on a wide screen the app is shown as a centered phone-width column. */}
      <div className="mx-auto flex h-full max-w-md flex-col bg-paper shadow-xl print:block print:h-auto print:max-w-none print:shadow-none">
        <main className="relative min-h-0 flex-1 overflow-y-auto print:overflow-visible">
          {printOpen ? (
            <PrintPage onBack={() => setPrintOpen(false)} />
          ) : (
            <>
              {tab === "map" && <MapPage />}
              {tab === "preparedness" && <PreparednessPage key={prepKey} initialTab={prepSub} onOpenPrint={() => setPrintOpen(true)} />}
              {tab === "community" && <CommunityPage />}
              {tab === "guide" && <GuidePage />}
              {tab === "appearance" && <AppearancePage />}
            </>
          )}
        </main>
        <div className="print:hidden">
          <BottomNav
            active={tab}
            onChange={(t) => {
              setPrintOpen(false);
              setPrepSub(undefined);
              setTab(t);
            }}
          />
        </div>
      </div>
      </NavContext.Provider>
      </AiProvider>
    </AppStateProvider>
    </AppearanceProvider>
  );
}
