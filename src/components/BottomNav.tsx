import { ClipboardCheck, Map as MapIcon, MessageCircle, Palette, Users, type LucideIcon } from "lucide-react";

export type TabId = "map" | "preparedness" | "community" | "guide" | "appearance";

const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: "map", label: "Karta", icon: MapIcon },
  { id: "preparedness", label: "Min beredskap", icon: ClipboardCheck },
  { id: "community", label: "Gemenskap", icon: Users },
  { id: "guide", label: "Guide", icon: MessageCircle },
  { id: "appearance", label: "Utseende", icon: Palette },
];

type Props = { active: TabId; onChange: (tab: TabId) => void };

export default function BottomNav({ active, onChange }: Props) {
  return (
    <nav aria-label="Huvudmeny" className="border-t border-sand-200 bg-paper pb-[env(safe-area-inset-bottom)]">
      <ul className="grid grid-cols-5">
        {TABS.map(({ id, label, icon: Icon }) => {
          const isActive = id === active;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => onChange(id)}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-16 w-full flex-col items-center justify-center gap-1 text-xs font-medium ${
                  isActive ? "text-forest-700" : "text-ink-soft"
                }`}
              >
                <span className={`rounded-full px-3 py-1 ${isActive ? "bg-forest-100" : ""}`}>
                  <Icon size={22} aria-hidden="true" />
                </span>
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
