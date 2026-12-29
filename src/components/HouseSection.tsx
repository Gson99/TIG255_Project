import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Lightbulb, LightbulbOff, ShoppingCart, Undo2 } from "lucide-react";
import { TARGETS } from "../config";
import {
  coverageText,
  HEAT_QUEST_ID,
  HOUSE_DAYS,
  houseDay,
  houseHeadline,
  houseNextStep,
  houseResult,
  houseStatus,
  houseTaskText,
  LIGHT_QUEST_ID,
  nextPurchase,
  planPurchase,
} from "../logic/house";
import { isExerciseDue, markExercised, passedPlan } from "../logic/exerciseReminder";
import { livesAlone } from "../logic/solo";
import { useApp } from "../state/AppStateContext";
import { useRerenderOnReturn } from "../state/useRerenderOnReturn";
import ExerciseReminderCard from "./ExerciseReminderCard";
import HouseScene from "./HouseScene";
import InventoryField from "./InventoryField";
import MiniExercise from "./MiniExercise";
import { scrollBelowTabs } from "./ui/scrollBelowTabs";

/** After day 7 comes the result. */
const RESULT = HOUSE_DAYS + 1;

type RowId = "water" | "food" | "heat" | "light";

type Props = { onOpenShoppingList?: () => void; onOpenQuests?: () => void; onChangeInterval?: () => void };

/** The drawn home: what is there, and a walk through seven days without power. */
export default function HouseSection({ onOpenShoppingList, onOpenQuests, onChangeInterval }: Props) {
  const { state, update } = useApp();
  useRerenderOnReturn();
  const status = houseStatus(state);
  // null = the power is on. Local only, never saved.
  const [day, setDay] = useState<number | null>(null);
  const [open, setOpen] = useState<RowId | null>(null);
  const mainButton = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  // The two-minute exercise: the steps are done in the dark, the result with the lamp on again.
  const [exercise, setExercise] = useState<"steps" | "result" | null>(null);

  const today = day === null ? null : houseDay(status, day);
  const { household } = state;
  const filledIn = status.waterDays !== undefined && status.foodDays !== undefined;
  // No announcements while an amount is being typed, or the whole day would be read out at every key.
  const typing = open === "water" || open === "food";
  // A first reminder waits until the field is closed, or it would push the field down while it is typed in.
  const [fillingIn, setFillingIn] = useState(false);
  const waiting = typing && fillingIn;
  const now = new Date();
  const reminder = day === null && exercise === null && !waiting && isExerciseDue(state, now) && !passedPlan(state.exercise, now);

  // Keeps the drawing, the text and the buttons together below the sticky tab bar.
  useEffect(() => {
    if ((day !== null || exercise !== null) && card.current) scrollBelowTabs(card.current);
  }, [day, exercise]);

  // Back from the exercise: its buttons are gone, so the house is shown again and the focus goes to the main button.
  const wasExercising = useRef(false);
  useEffect(() => {
    if (exercise === null && wasExercising.current) {
      if (card.current) scrollBelowTabs(card.current);
      focusMain();
    }
    wasExercising.current = exercise !== null;
  }, [exercise]);

  function focusMain() {
    mainButton.current?.focus({ preventScroll: true });
  }

  function startExercise() {
    setOpen(null);
    setExercise("steps");
  }

  function finishExercise() {
    update((s) => markExercised(s, new Date()));
    setExercise("result");
  }

  function goTo(next: number | null) {
    setDay(next);
    setOpen(null);
  }

  /** For buttons that disappear: keyboard focus moves to the one that stays. */
  function goToFromSideButton(next: number | null) {
    goTo(next);
    focusMain();
  }

  function handleMain() {
    if (day === null) goTo(1);
    else goTo(day === RESULT ? null : day + 1);
  }

  function toggle(id: RowId) {
    setOpen(open === id ? null : id);
    setFillingIn(waiting || !filledIn);
  }
  const supplyStatus = (days: number | undefined) => (days === undefined ? "ej ifyllt" : `${days} av ${HOUSE_DAYS} dagar`);

  return (
    <div className="space-y-3">
      <div ref={card} data-house-card className="rounded-2xl border border-sand-200 bg-white p-3 shadow-sm">
        <HouseScene
          adults={household.adults}
          children={household.children}
          pets={household.pets}
          home={!household.housingKnown ? "hem" : household.housingType === "lägenhet" ? "lägenhet" : "hus"}
          water={today ? today.waterLeft : status.waterDays}
          food={today ? today.foodLeft : status.foodDays}
          warm={status.warm}
          light={status.light}
          blackout={day !== null || exercise === "steps"}
          practising={exercise === "steps"}
          reminder={reminder}
          onLampClick={startExercise}
        />

        {exercise !== null && <MiniExercise onDone={finishExercise} onClose={() => setExercise(null)} onOpenQuests={onOpenQuests} />}

        {day === null && exercise === null && !waiting && <ExerciseReminderCard onStart={startExercise} onLeave={focusMain} onChangeInterval={onChangeInterval} />}

        {day === null && exercise === null && (
          <div className="mt-3">
            <p className="text-2xl font-semibold text-forest-900">{houseHeadline(status)}</p>
            <p className="text-sm text-ink-soft">{coverageText(status)}</p>
            {filledIn && <p className="mt-2 rounded-xl bg-forest-50 p-3 text-forest-900">{houseNextStep(state)}</p>}
            <PurchaseButton onOpenShoppingList={onOpenShoppingList} />
            <p className="mt-2 text-sm text-ink-soft">Knappen nedanför spelar upp en vecka utan el, dag för dag.</p>
          </div>
        )}

        <div aria-live={typing ? "off" : "polite"} aria-atomic="true">
          {day !== null && today && (
            <div className="mt-3">
              <p className="text-lg font-semibold text-forest-900">
                {day === RESULT ? `Efter ${HOUSE_DAYS} dagar` : `Dag ${day} av ${HOUSE_DAYS}`}
              </p>
              {day === RESULT ? <p>{houseResult(status)}</p> : <p>{today.lines.water}</p>}
              {day !== RESULT && <p>{today.lines.food}</p>}
              {(day === 1 || day === RESULT) && (
                <>
                  <p className="mt-1">{today.lines.heat}</p>
                  <p className="mt-1">{today.lines.light}</p>
                </>
              )}
              {day === RESULT && <p className="mt-2 rounded-xl bg-forest-50 p-3 text-forest-900">{houseNextStep(state)}</p>}
            </div>
          )}
        </div>

        {/* Outside the live region, or the whole result would be read out again when the button changes. */}
        {day === RESULT && <PurchaseButton onOpenShoppingList={onOpenShoppingList} />}

        <div hidden={exercise !== null} className={exercise === null ? "mt-3 flex flex-wrap gap-2" : undefined}>
          <button
            ref={mainButton}
            type="button"
            onClick={handleMain}
            className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-forest-600 px-4 font-semibold text-white hover:bg-forest-700"
          >
            {day === null ? (
              <>
                <LightbulbOff size={18} aria-hidden="true" /> Släck strömmen
              </>
            ) : day === RESULT ? (
              <>
                <Lightbulb size={18} aria-hidden="true" /> Tänd igen
              </>
            ) : day === HOUSE_DAYS ? (
              "Visa resultatet"
            ) : (
              "Nästa dag"
            )}
          </button>
          {day !== null && day !== RESULT && (
            <button type="button" onClick={() => goToFromSideButton(null)} className="btn-secondary">
              <Lightbulb size={18} aria-hidden="true" /> Tänd igen
            </button>
          )}
        </div>
        {day !== null && day < HOUSE_DAYS && (
          <button
            type="button"
            onClick={() => goToFromSideButton(RESULT)}
            className="mt-1 min-h-11 w-full text-sm font-medium text-ink-soft underline underline-offset-2"
          >
            Visa resultatet
          </button>
        )}
      </div>

      {/* Out of the way while the exercise is going on. */}
      <ul hidden={exercise !== null} className="divide-y divide-sand-200 rounded-2xl border border-sand-200 bg-white shadow-sm">
        <Row id="water" label="Vatten" status={supplyStatus(status.waterDays)} open={open === "water"} onToggle={toggle}>
          <InventoryField targetId="water" />
          <p className="mt-2 text-sm text-ink-soft">
            Huset räknar med MCF:s minimum: {TARGETS.water.litersPerPersonPerDayMin} liter per person och dygn.
          </p>
        </Row>
        <Row id="food" label="Mat" status={supplyStatus(status.foodDays)} open={open === "food"} onToggle={toggle}>
          <InventoryField targetId="food" />
          <p className="mt-2 text-sm text-ink-soft">Huset räknar med {HOUSE_DAYS} dagar.</p>
        </Row>
        <Row id="heat" label="Värme" status={status.warm ? "klart" : "inte avbockat"} open={open === "heat"} onToggle={toggle}>
          <QuestToggle questId={HEAT_QUEST_ID} />
        </Row>
        <Row id="light" label="Ljus och laddning" status={status.light ? "klart" : "inte avbockat"} open={open === "light"} onToggle={toggle}>
          <QuestToggle questId={LIGHT_QUEST_ID} />
        </Row>
      </ul>
    </div>
  );
}

/** Puts the next step on the shopping list. Once it is there, the same button opens the list. */
function PurchaseButton({ onOpenShoppingList }: { onOpenShoppingList?: () => void }) {
  const { state, update } = useApp();
  const purchase = nextPurchase(state);
  if (!purchase) return null;
  const planned = (state.houseGoals[purchase.supply] ?? 0) >= purchase.goalDays;

  return (
    <div className="mt-2">
      <p role="status" className={planned ? "mb-1 flex items-center gap-1 text-sm text-ink-soft" : "sr-only"}>
        {planned && (
          <>
            <Check size={16} aria-hidden="true" /> Ligger i inköpslistan.
          </>
        )}
      </p>
      {(!planned || onOpenShoppingList) && (
        <button
          type="button"
          onClick={() => (planned ? onOpenShoppingList?.() : update((s) => planPurchase(s, purchase)))}
          className="btn-secondary w-full justify-center"
        >
          <ShoppingCart size={18} aria-hidden="true" /> {planned ? "Öppna inköpslistan" : "Lägg i inköpslistan"}
        </button>
      )}
    </div>
  );
}

type RowProps = {
  id: RowId;
  label: string;
  status: string;
  open: boolean;
  onToggle: (id: RowId) => void;
  children: ReactNode;
};

function Row({ id, label, status, open, onToggle, children }: RowProps) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={open}
        aria-controls={`hem-${id}`}
        className="flex min-h-12 w-full items-center gap-2 px-4 py-2 text-left"
      >
        <span className="flex-1 font-medium">{label}</span>
        <span className="text-sm text-ink-soft">{status}</span>
        <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-forest-700 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </button>
      <div id={`hem-${id}`} hidden={!open} className="px-4 pb-4">
        {open && children}
      </div>
    </li>
  );
}

function QuestToggle({ questId }: { questId: string }) {
  const { state, toggleQuest } = useApp();
  const done = state.completedQuestIds.includes(questId);

  return (
    <div className="space-y-3">
      <p>{houseTaskText(questId, livesAlone(state))}</p>
      <button type="button" onClick={() => toggleQuest(questId)} className="btn-secondary">
        {done ? <Undo2 size={18} aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}
        {done ? "Ångra" : "Bocka av"}
      </button>
    </div>
  );
}
