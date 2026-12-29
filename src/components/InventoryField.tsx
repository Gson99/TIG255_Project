import { useApp } from "../state/AppStateContext";
import { getActiveTarget, getBaseTarget, formatAmount } from "../logic/targets";
import { livesAlone } from "../logic/solo";
import type { TargetId } from "../types";
import NumberField from "./ui/NumberField";
import ProgressBar from "./ui/ProgressBar";

/** "Hur mycket har ni?" ("du" when living alone) + a small bar against the active target. */
export default function InventoryField({ targetId }: { targetId: TargetId }) {
  const { state, setInventory } = useApp();
  const base = getBaseTarget(state, targetId);
  const target = getActiveTarget(state, targetId);
  if (!base || !target) return null;

  const have = state.inventory[targetId];
  const solo = livesAlone(state);

  return (
    <div className="space-y-2">
      <NumberField
        label={solo ? "Hur mycket har du?" : "Hur mycket har ni?"}
        value={have}
        unit={base.unit}
        placeholder="0"
        onCommit={(v) => setInventory(targetId, v)}
      />
      <ProgressBar value={target.value > 0 ? (have ?? 0) / target.value : 0} label="Förråd jämfört med mål" size="sm" />
      <p className="text-sm text-ink-soft">
        {have === undefined
          ? "Ej ifyllt än"
          : `${solo ? "Du" : "Ni"} har ${have.toLocaleString("sv-SE")} av ${formatAmount(target.value, base.unit)}`}
      </p>
    </div>
  );
}
