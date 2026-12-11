import type { LayerId } from "../../types";

export type LayerOption = { id: LayerId; label: string };

type Props = {
  options: LayerOption[];
  visible: Set<LayerId>;
  onToggle: (id: LayerId) => void;
};

/** Filter chips for map layers. Horizontally scrollable on small screens. */
export default function LayerChips({ options, visible, onToggle }: Props) {
  return (
    <div className="no-scrollbar flex gap-2 overflow-x-auto px-3 py-2" role="group" aria-label="Kartlager">
      {options.map(({ id, label }) => {
        const on = visible.has(id);
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(id)}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-medium shadow-sm ${
              on
                ? "border-forest-600 bg-forest-600 text-white"
                : "border-sand-300 bg-paper text-ink"
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
