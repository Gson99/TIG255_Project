import { useId, useState } from "react";

type Props = {
  label: string;
  value: number | undefined;
  unit: string;
  onCommit: (value: number | null) => void;
  placeholder?: string;
};

/**
 * Number input that lets the user clear and retype freely.
 * Valid numbers are committed immediately; an empty field commits null on blur.
 */
export default function NumberField({ label, value, unit, onCommit, placeholder }: Props) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === undefined ? "" : String(value));

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm text-ink-soft">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          value={shown}
          placeholder={placeholder}
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            const n = Number(text);
            if (text.trim() !== "" && Number.isFinite(n) && n >= 0) onCommit(n);
          }}
          onBlur={() => {
            if (draft !== null && draft.trim() === "") onCommit(null);
            setDraft(null);
          }}
          className="min-h-11 w-28 rounded-lg border border-sand-300 bg-white px-3 text-base"
        />
        <span className="text-ink-soft">{unit}</span>
      </div>
    </div>
  );
}
