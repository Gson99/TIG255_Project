import { useEffect, useState } from "react";
import { ShoppingCart } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { shoppingList } from "../logic/quickAnswers";

const KEY = "nara-inkopslista";

function loadChecked(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Concrete shopping list from the analysis (persona test 2026-12-17: "vad ska jag köpa?"). Calculated by the app from
 * MCF's targets, no AI. What is ticked off is kept on this device only.
 */
export default function ShoppingList() {
  const { state } = useApp();
  const items = shoppingList(state);
  const [checked, setChecked] = useState<string[]>(loadChecked);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(checked));
    } catch {
      // storage unavailable: the ticks last until the page closes
    }
  }, [checked]);

  if (items.length === 0) return <p className="rounded-2xl bg-forest-50 p-4 text-forest-900">Inget att köpa enligt MCF:s mål. Bra jobbat.</p>;

  return (
    <div className="rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
      <p className="mb-2 flex items-center gap-2 text-sm text-ink-soft">
        <ShoppingCart size={16} aria-hidden="true" /> Räknat av appen utifrån det ni fyllt i och MCF:s checklista, ingen AI.
      </p>
      <ul className="space-y-2">
        {items.map((i) => {
          const done = checked.includes(i.id);
          return (
            <li key={i.id}>
              <label className="flex min-h-11 cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={done}
                  onChange={() => setChecked((c) => (done ? c.filter((x) => x !== i.id) : [...c, i.id]))}
                  className="mt-1 h-6 w-6 shrink-0 accent-forest-600"
                />
                <span>
                  <span className={done ? "text-ink-soft line-through" : "font-medium"}>{i.text}</span>
                  <span className="block text-sm text-ink-soft">
                    {i.why} ({i.source})
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-ink-soft">Kryssen sparas bara på den här enheten. Fyll sedan i det ni har under fliken Hushåll, så räknas listan om.</p>
    </div>
  );
}
