import { useApp } from "../state/AppStateContext";
import { getActiveTarget, getBaseTarget, formatAmount } from "../logic/targets";
import type { TargetId } from "../types";
import NumberField from "./ui/NumberField";
import ProgressBar from "./ui/ProgressBar";

/** "Hur mycket har ni?" + a small bar against the active target. */
export default function InventoryField({ targetId }: { targetId: TargetId }) {
  const { state, setInventory } = useApp();
  const base = getBaseTarget(state, targetId);
  const target = getActiveTarget(state, targetId);
  if (!base || !target) return null;

  const have = state.inventory[targetId];

  return (
    <div className="space-y-2">
      <NumberField
        label="Hur mycket har ni?"
        value={have}
        unit={base.unit}
        placeholder="0"
        onCommit={(v) => setInventory(targetId, v)}
      />
      <ProgressBar value={target.value > 0 ? (have ?? 0) / target.value : 0} label="Förråd jämfört med mål" size="sm" />
      <p className="text-sm text-ink-soft">
        Ni har {(have ?? 0).toLocaleString("sv-SE")} av {formatAmount(target.value, base.unit)}
      </p>
    </div>
  );
}
