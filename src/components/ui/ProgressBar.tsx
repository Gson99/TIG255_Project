type Props = { value: number; label?: string; size?: "sm" | "md" };

/** Calm horizontal progress bar (0–1). */
export default function ProgressBar({ value, label, size = "md" }: Props) {
  const pct = Math.round(Math.min(Math.max(value, 0), 1) * 100);
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
      className={`w-full overflow-hidden rounded-full bg-sand-200 ${size === "sm" ? "h-1.5" : "h-2.5"}`}
    >
      <div
        className="h-full rounded-full bg-forest-500 transition-[width] duration-500"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
