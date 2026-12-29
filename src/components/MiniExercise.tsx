import { useEffect, useId, useRef, useState } from "react";
import { individualQuests } from "../data/quests";
import { HEAT_QUEST_ID, LIGHT_QUEST_ID } from "../logic/house";
import { livesAlone } from "../logic/solo";
import { useApp } from "../state/AppStateContext";
import PlanExercise from "./PlanExercise";

type Step = {
  /** Shown in the result. */
  short: string;
  /** The task that helps if this did not work. */
  questId: string;
  title: string;
  text: string;
  tip: string;
};

/** The three tasks are the app's own. The tips repeat what the MCF texts in quests.json already say. */
function steps(solo: boolean): Step[] {
  return [
    {
      short: "Hitta ficklampan",
      questId: LIGHT_QUEST_ID,
      title: "Hitta ficklampan",
      text: "Släck taklampan om det känns tryggt. Gå lugnt och hämta ficklampan. Eller sitt kvar och berätta var ficklampan ligger.",
      tip: "Förslag från Nära: ta tid om du vill, men skynda inte.",
    },
    {
      short: "Ett rum att hålla värmen i",
      questId: HEAT_QUEST_ID,
      title: "Håll värmen",
      text: solo
        ? "Vilket rum är du i om värmen försvinner? Gå dit och se efter var filtarna finns."
        : "Var samlas ni för att hålla värmen? Gå dit och se efter var filtarna finns.",
      tip: solo
        ? "MCF: klä dig i lager, med ull närmast kroppen."
        : "MCF: det är lättare att hålla värmen om ni är flera i samma rum. Klä er i lager, med ull närmast kroppen.",
    },
    {
      short: "Information utan internet",
      questId: "q-radio",
      title: "Få information utan internet",
      text: `Hur får ${solo ? "du" : "ni"} veta vad som händer utan internet? Leta fram en radio som går utan el och hitta P4.`,
      tip: "MCF: Sveriges Radio P4 är beredskapskanal. Radion kan gå på batteri, solceller eller vev.",
    },
  ];
}

const elapsed = (start: number) => Math.floor((Date.now() - start) / 1000);
const secondsText = (seconds: number) => `${seconds} ${seconds === 1 ? "sekund" : "sekunder"}`;

type StopwatchProps = {
  /** null = not running. */
  start: number | null;
  /** null = never started. */
  seconds: number | null;
  onStart: (start: number | null) => void;
  onSeconds: (seconds: number) => void;
};

/** A stopwatch that the user starts and stops. The ticking number is not read out. */
function Stopwatch({ start, seconds, onStart, onSeconds }: StopwatchProps) {
  const running = start !== null;

  useEffect(() => {
    if (start === null) return;
    const timer = window.setInterval(() => onSeconds(elapsed(start)), 250);
    return () => window.clearInterval(timer);
  }, [start]);

  function toggle() {
    onSeconds(start === null ? 0 : elapsed(start));
    onStart(start === null ? Date.now() : null);
  }

  const time = secondsText(seconds ?? 0);

  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <button type="button" onClick={toggle} className="btn-secondary">
        {running ? "Stoppa tidtagningen" : "Ta tid (frivilligt)"}
      </button>
      {running && <span aria-hidden="true">{time}</span>}
      <span role="status">{!running && seconds !== null ? `Det tog ${time}.` : ""}</span>
    </div>
  );
}

type Props = {
  /** All three steps are answered. */
  onDone: () => void;
  /** Cancelled, or closed after the result. */
  onClose: () => void;
  onOpenQuests?: () => void;
};

/** "Övning: strömmen gick precis": three short steps. */
export default function MiniExercise({ onDone, onClose, onOpenQuests }: Props) {
  const solo = livesAlone(useApp().state);
  const all = steps(solo);
  const [answers, setAnswers] = useState<boolean[]>([]);
  // The time is only shown in the result, never saved.
  const [start, setStart] = useState<number | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const step = all[answers.length];
  const finished = answers.length === all.length;
  const heading = useRef<HTMLHeadingElement>(null);
  const textId = useId();

  // On start and on the result, where the buttons that had the focus are gone.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [finished]);

  function answer(ok: boolean) {
    // Answering stops a stopwatch that is still running.
    if (start !== null) {
      setSeconds(elapsed(start));
      setStart(null);
    }
    setAnswers([...answers, ok]);
    if (answers.length === all.length - 1) onDone();
  }

  if (finished) {
    const good = all.filter((_, i) => answers[i]);
    const fix = all.filter((_, i) => !answers[i]);
    return (
      <div className="mt-3 space-y-3">
        <h3 ref={heading} tabIndex={-1} className="text-lg font-semibold text-forest-900">
          Övningen är klar
        </h3>
        {seconds !== null && <p>Tiden för första steget: {secondsText(seconds)}.</p>}
        {good.length > 0 && (
          <div>
            <p className="font-medium">Det här gick bra</p>
            <ul className="list-disc pl-5">
              {good.map((s) => (
                <li key={s.short}>{s.short}</li>
              ))}
            </ul>
          </div>
        )}
        {fix.length > 0 && (
          <div className="rounded-xl bg-forest-50 p-3">
            <p className="font-medium text-forest-900">Det här kan fixas</p>
            <ul className="list-disc pl-5">
              {fix.map((s) => (
                <li key={s.short}>
                  {s.short}
                  <span className="block text-sm text-ink-soft">
                    Uppdrag: {individualQuests.find((q) => q.id === s.questId)?.title}
                  </span>
                </li>
              ))}
            </ul>
            {onOpenQuests && (
              <button type="button" onClick={onOpenQuests} className="btn-secondary mt-2">
                Öppna Uppdrag
              </button>
            )}
          </div>
        )}
        <div className="border-t border-sand-200 pt-3">
          <PlanExercise />
        </div>
        <button type="button" onClick={onClose} className="btn-secondary w-full justify-center">
          Stäng övningen
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3">
      <h3 ref={heading} tabIndex={-1} aria-describedby={textId} className="text-lg font-semibold text-forest-900">
        Övning: strömmen gick precis
      </h3>
      <p className="text-sm text-ink-soft">Det här är en övning. Strömmen är inte borta på riktigt.</p>
      <div id={textId} aria-live="polite" aria-atomic="true" className="mt-3">
        <p className="text-sm text-ink-soft">
          Steg {answers.length + 1} av {all.length}
        </p>
        <p className="font-semibold">{step.title}</p>
        <p>{step.text}</p>
        <p className="mt-1 text-sm text-ink-soft">{step.tip}</p>
      </div>
      {answers.length === 0 && <Stopwatch start={start} seconds={seconds} onStart={setStart} onSeconds={setSeconds} />}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => answer(true)}
          className="min-h-12 rounded-xl bg-forest-600 px-3 font-semibold text-white hover:bg-forest-700"
        >
          Det gick bra
        </button>
        <button type="button" onClick={() => answer(false)} className="btn-secondary justify-center">
          Behöver fixas
        </button>
      </div>
      <button type="button" onClick={onClose} className="mt-1 min-h-11 w-full text-sm font-medium text-ink-soft underline underline-offset-2">
        Avbryt övningen
      </button>
    </div>
  );
}
