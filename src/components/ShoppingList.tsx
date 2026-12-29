import { useEffect, useRef, useState } from "react";
import { Check, ShoppingCart, Undo2 } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import {
  completePurchase,
  dropPurchase,
  inFullList,
  plannedPurchases,
  planPurchase,
  purchaseText,
  purchaseWhy,
  stockText,
  type HousePurchase,
  type HouseSupply,
} from "../logic/house";
import { shoppingList } from "../logic/quickAnswers";
import { livesAlone } from "../logic/solo";
import type { AppState } from "../types";

const KEY = "nara-inkopslista";

function loadChecked(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** The latest "Jag har köpt det" for one supply, kept so that it can be undone. */
type Receipt = { purchase: HousePurchase; before: number | undefined };

function undoPurchase(s: AppState, { purchase, before }: Receipt): AppState {
  const inventory = { ...s.inventory };
  if (before === undefined) delete inventory[purchase.supply];
  else inventory[purchase.supply] = before;
  return planPurchase({ ...s, inventory }, purchase);
}

/** Where keyboard focus goes when the pressed button has disappeared. */
// A new object every time, so that focus also moves twice in a row to the same place. null = the heading.
type FocusTarget = { receipt: HouseSupply | null };

/** "Nästa inköp": what was picked under the house. Marking it as bought fills up the stock, and the house with it. */
function NextPurchases() {
  const { state, update } = useApp();
  const purchases = plannedPurchases(state);
  const [receipts, setReceipts] = useState<Partial<Record<HouseSupply, Receipt>>>({});
  const [focus, setFocus] = useState<FocusTarget | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const receiptRefs = useRef<Partial<Record<HouseSupply, HTMLParagraphElement | null>>>({});
  const bought = (["water", "food"] as const).flatMap((supply) => receipts[supply] ?? []);

  useEffect(() => {
    if (!focus) return;
    if (focus.receipt) receiptRefs.current[focus.receipt]?.focus();
    // Without a box there is no heading of its own, so the section heading takes over.
    else (headingRef.current ?? document.getElementById("inkopslista-h"))?.focus();
  }, [focus]);

  function buy(purchase: HousePurchase) {
    setReceipts((r) => ({ ...r, [purchase.supply]: { purchase, before: state.inventory[purchase.supply] } }));
    update((s) => completePurchase(s, purchase));
    setFocus({ receipt: purchase.supply });
  }

  function undo(receipt: Receipt) {
    update((s) => undoPurchase(s, receipt));
    setReceipts((r) => {
      const rest = { ...r };
      delete rest[receipt.purchase.supply];
      return rest;
    });
    setFocus({ receipt: null });
  }

  function remove(supply: HouseSupply) {
    update((s) => dropPurchase(s, supply));
    setFocus({ receipt: null });
  }

  if (purchases.length === 0 && bought.length === 0) return null;
  const who = livesAlone(state) ? "du" : "ni";

  return (
    <div className="mb-3 rounded-2xl border border-forest-200 bg-forest-50 p-4">
      <h3 ref={headingRef} tabIndex={-1} className="font-semibold text-forest-900">
        Nästa inköp
      </h3>
      {bought.map((receipt) => {
        const { supply } = receipt.purchase;
        return (
          <div key={supply} className="mt-2">
            <p
              ref={(el) => {
                receiptRefs.current[supply] = el;
              }}
              tabIndex={-1}
              className="flex items-start gap-2"
            >
              <Check size={18} aria-hidden="true" className="mt-1 shrink-0 text-forest-700" />
              <span>
                Sparat: {who} har {stockText(supply, state.inventory[supply] ?? 0)}. Huset är uppdaterat.
              </span>
            </p>
            <button
              type="button"
              onClick={() => undo(receipt)}
              aria-label={`Ångra köpet av ${supply === "water" ? "vatten" : "mat"}`}
              className="btn-secondary mt-2"
            >
              <Undo2 size={18} aria-hidden="true" /> Ångra
            </button>
          </div>
        );
      })}
      <ul className="space-y-3">
        {purchases.map((p) => (
          <li key={p.supply} className="mt-2">
            <p className="font-medium">{purchaseText(p)}</p>
            <p className="text-sm text-ink-soft">{purchaseWhy(p)}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => buy(p)} className="btn-secondary">
                <Check size={18} aria-hidden="true" /> Jag har köpt det
              </button>
              <button
                type="button"
                onClick={() => remove(p.supply)}
                aria-label={`Ta bort ${purchaseText(p)} från inköpslistan`}
                className="min-h-11 px-2 text-sm font-medium text-ink-soft underline underline-offset-2"
              >
                Ta bort
              </button>
            </div>
          </li>
        ))}
      </ul>
      {purchases.length > 0 && (
        <p className="mt-3 text-xs text-ink-soft">
          Valt under huset på Översikt.{inFullList(state, purchases) && " Det ingår i mängden i listan här nedanför."}
        </p>
      )}
    </div>
  );
}

export default function ShoppingList() {
  return (
    <>
      <NextPurchases />
      <FullList />
    </>
  );
}

/**
 * Concrete shopping list from the analysis (persona test 2026-12-17: "vad ska jag köpa?"). Calculated by the app from
 * MCF's targets, no AI. What is ticked off is kept on this device only.
 */
function FullList() {
  const { state } = useApp();
  const items = shoppingList(state);
  const [checked, setChecked] = useState<string[]>(loadChecked);
  const who = livesAlone(state) ? "du" : "ni";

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
        <ShoppingCart size={16} aria-hidden="true" /> Räknat av appen utifrån det {who} fyllt i och MCF:s checklista, ingen AI.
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
      <p className="mt-2 text-xs text-ink-soft">Kryssen sparas bara på den här enheten. Fyll sedan i det {who} har under fliken Hushåll, så räknas listan om.</p>
    </div>
  );
}
