import { useId, useState } from "react";
import { Plus, X } from "lucide-react";
import { competencies } from "../data/community";
import { THING_OPTIONS, shareChoice, type ShareChoice } from "../logic/vemKanVad";
import type { GroupMember } from "../types";

const CHOICES: { id: ShareChoice; label: string }[] = [
  { id: "ja", label: "Delar gärna" },
  { id: "nej", label: "Vill inte dela" },
  { id: "fragar", label: "Inte bestämt" },
];

type Option = { id: string; label: string };

/** Checkboxes for known options plus free text. Selected values are option ids or free text. */
function ChipPicker({ legend, options, selected, onChange, placeholder }: { legend: string; options: Option[]; selected: string[]; onChange: (next: string[]) => void; placeholder: string }) {
  const inputId = useId();
  const [text, setText] = useState("");
  const known = new Set(options.map((o) => o.id));
  const custom = selected.filter((s) => !known.has(s));
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  const add = () => {
    const t = text.trim();
    if (t && !selected.some((s) => s.toLowerCase() === t.toLowerCase())) onChange([...selected, t]);
    setText("");
  };

  return (
    <fieldset className="space-y-1">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = selected.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(o.id)}
              className={`min-h-11 rounded-xl border px-3 text-sm ${on ? "border-forest-600 bg-forest-600 text-white" : "border-forest-300 bg-white text-forest-800"}`}
            >
              {o.label}
            </button>
          );
        })}
        {custom.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => toggle(c)}
            aria-label={`Ta bort ${c}`}
            className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-forest-600 bg-forest-600 px-3 text-sm text-white"
          >
            {c} <X size={14} aria-hidden="true" />
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <label htmlFor={inputId} className="sr-only">
          {placeholder}
        </label>
        <input
          id={inputId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-sand-300 bg-white px-3 text-base"
        />
        <button type="button" onClick={add} disabled={!text.trim()} className="btn-secondary disabled:opacity-60">
          <Plus size={16} aria-hidden="true" /> Lägg till
        </button>
      </div>
    </fieldset>
  );
}

/** "Vem kan vad?" and "Vem har vad?" for one member. Sharing is voluntary, and "Vill inte dela" clears and hides the lists. */
export default function MemberSkillsEditor({ member, onChange }: { member: GroupMember; onChange: (m: GroupMember) => void }) {
  const choice = shareChoice(member);
  const set = (patch: Partial<GroupMember>) => {
    const next: GroupMember = { ...member, ...patch };
    if (!next.skills?.length) delete next.skills;
    if (!next.things?.length) delete next.things;
    onChange(next);
  };
  const choose = (c: ShareChoice) => {
    if (c === "nej") {
      const next = { ...member, share: "nej" as const };
      delete next.skills;
      delete next.things;
      onChange(next);
    } else if (c === "ja") set({ share: "ja" });
    else {
      const next = { ...member };
      delete next.share;
      onChange(next);
    }
  };

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Vill {member.name.trim() || "personen"} dela vad hen kan och har?</legend>
        <div className="flex flex-wrap gap-2" role="group">
          {CHOICES.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={choice === c.id}
              onClick={() => choose(c.id)}
              className={`min-h-11 rounded-xl border px-3 text-sm font-medium ${choice === c.id ? "border-forest-600 bg-forest-600 text-white" : "border-forest-300 bg-white text-forest-800"}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-ink-soft">Det är frivilligt. Med Vill inte dela sparas, används och skickas ingenting om det här.</p>
      </fieldset>
      {choice !== "nej" && (
        <>
          <ChipPicker
            legend="Vad kan hen? (kunskaper)"
            options={competencies.map((c) => ({ id: c.id, label: c.name }))}
            selected={member.skills ?? []}
            onChange={(skills) => set({ skills })}
            placeholder="Annat hen kan, till exempel barnpassning"
          />
          <ChipPicker
            legend="Vad har hen? (saker)"
            options={THING_OPTIONS}
            selected={member.things ?? []}
            onChange={(things) => set({ things })}
            placeholder="Annat hen har, till exempel stege"
          />
          <p className="text-xs text-ink-soft">
            Förslagen kommer från MCF (erfarenhet av kris, körkort, vana av barn eller sjuka, el, vatten, lås, brandskydd, matlagning) och från Ready Together, en brittisk
            källa (första hjälpen, språk, teckenspråk, elverk, verktyg, förvaringsplats, bil, radio). Använd aldrig grill eller elverk inomhus (Ready Together).
          </p>
        </>
      )}
    </div>
  );
}
