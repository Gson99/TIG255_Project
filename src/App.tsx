import { useState } from "react";
import BottomNav, { type TabId } from "./components/BottomNav";
import MapPage from "./pages/MapPage";
import PreparednessPage from "./pages/PreparednessPage";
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

  return (
    <AppearanceProvider>
    <AppStateProvider>
      <AiProvider>
      {/* Mobile-first: on a wide screen the app is shown as a centered phone-width column. */}
      <div className="mx-auto flex h-full max-w-md flex-col bg-paper shadow-xl print:block print:h-auto print:max-w-none print:shadow-none">
        <main className="relative min-h-0 flex-1 overflow-y-auto print:overflow-visible">
          {printOpen ? (
            <PrintPage onBack={() => setPrintOpen(false)} />
          ) : (
            <>
              {tab === "map" && <MapPage />}
              {tab === "preparedness" && <PreparednessPage onOpenPrint={() => setPrintOpen(true)} />}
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
              setTab(t);
            }}
          />
        </div>
      </div>
      </AiProvider>
    </AppStateProvider>
    </AppearanceProvider>
  );
}
