import { Check, Monitor, Moon, RotateCcw, Sun, type LucideIcon } from "lucide-react";
import PageHeader from "../components/PageHeader";
import {
  ACCENT_OPTIONS,
  TEXT_SIZE_OPTIONS,
  THEME_OPTIONS,
  type ThemeChoice,
} from "../logic/appearance";
import { useAppearance } from "../state/AppearanceContext";

const THEME_ICON: Record<ThemeChoice, LucideIcon> = { ljust: Sun, morkt: Moon, system: Monitor };

function Section({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="px-4 pb-8" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="text-xl font-semibold text-forest-800">
        {title}
      </h2>
      {hint && <p className="mt-1 text-sm text-ink-soft">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Ett val i en grupp. Ser ut som ett kort, fungerar som en radioknapp. */
function Choice({ selected, onSelect, children }: { selected: boolean; onSelect: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left ${
        selected ? "border-forest-600 bg-forest-50 ring-2 ring-forest-600" : "border-sand-300 bg-white hover:bg-forest-50"
      }`}
    >
      {children}
      {selected && <Check size={18} aria-hidden="true" className="ml-auto shrink-0 text-forest-700" />}
    </button>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-sand-300 bg-white px-3 py-2">
      <span className="flex-1">
        <span className="block font-medium">{label}</span>
        <span className="block text-sm text-ink-soft">{hint}</span>
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden="true"
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors peer-focus-visible:outline-3 peer-focus-visible:outline-forest-400 ${
          checked ? "bg-forest-600" : "bg-sand-300"
        }`}
      >
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-paper shadow transition-[left] ${checked ? "left-6" : "left-1"}`} />
      </span>
    </label>
  );
}

export default function AppearancePage() {
  const { appearance: a, setAppearance, resetAppearance } = useAppearance();

  return (
    <div>
      <PageHeader title="Utseende" subtitle="Välj färger, tema och textstorlek. Sparas bara på den här enheten." />

      <Section id="tema" title="Tema">
        <div role="radiogroup" aria-labelledby="tema-h" className="space-y-2">
          {THEME_OPTIONS.map((o) => {
            const Icon = THEME_ICON[o.id];
            return (
              <Choice key={o.id} selected={a.theme === o.id} onSelect={() => setAppearance({ theme: o.id })}>
                <Icon size={20} aria-hidden="true" className="shrink-0 text-forest-700" />
                <span>
                  <span className="block font-medium">{o.label}</span>
                  <span className="block text-sm text-ink-soft">{o.hint}</span>
                </span>
              </Choice>
            );
          })}
        </div>
      </Section>

      <Section id="farg" title="Färg" hint="Färgen på knappar, rubriker och markeringar.">
        <div role="radiogroup" aria-labelledby="farg-h" className="grid grid-cols-2 gap-2">
          {ACCENT_OPTIONS.map((o) => (
            <Choice key={o.id} selected={a.accent === o.id} onSelect={() => setAppearance({ accent: o.id })}>
              <span aria-hidden="true" className="h-7 w-7 shrink-0 rounded-full border-2 border-white shadow" style={{ background: o.swatch }} />
              <span className="font-medium">{o.label}</span>
            </Choice>
          ))}
        </div>
      </Section>

      <Section id="text" title="Textstorlek">
        <div role="radiogroup" aria-labelledby="text-h" className="grid grid-cols-3 gap-2">
          {TEXT_SIZE_OPTIONS.map((o) => (
            <Choice key={o.id} selected={a.textSize === o.id} onSelect={() => setAppearance({ textSize: o.id })}>
              <span>
                <span aria-hidden="true" className="block font-semibold" style={{ fontSize: `${o.scale * 1.125}rem`, lineHeight: 1.2 }}>
                  Aa
                </span>
                <span className="block text-sm">{o.label}</span>
              </span>
            </Choice>
          ))}
        </div>
      </Section>

      <Section id="mer" title="Mer">
        <div className="space-y-2">
          <Toggle
            label="Hög kontrast"
            hint="Mörkare text och tydligare kanter."
            checked={a.highContrast}
            onChange={(v) => setAppearance({ highContrast: v })}
          />
          <Toggle
            label="Minska rörelser"
            hint="Stänger av animationer och övergångar."
            checked={a.reduceMotion}
            onChange={(v) => setAppearance({ reduceMotion: v })}
          />
          <Toggle
            label="Visa hemmet på Översikt"
            hint="Teckningen som visar hur länge vatten och mat räcker."
            checked={a.showHouse}
            onChange={(v) => setAppearance({ showHouse: v })}
          />
        </div>
      </Section>

      <Section id="forhandsvisning" title="Förhandsvisning">
        <div className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
          <p className="font-semibold text-forest-900">Vatten för en vecka</p>
          <p className="text-ink-soft">En vuxen behöver 3–5 liter vatten per dygn. (MCF, Vatten)</p>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">Så här ser en varning ut.</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="min-h-11 rounded-xl bg-forest-600 px-4 font-semibold text-white">
              Huvudknapp
            </button>
            <button type="button" className="btn-secondary">
              Annan knapp
            </button>
          </div>
        </div>
      </Section>

      <div className="px-4 pb-10">
        <button type="button" onClick={resetAppearance} className="btn-secondary w-full justify-center">
          <RotateCcw size={18} aria-hidden="true" /> Återställ utseendet
        </button>
      </div>
    </div>
  );
}
