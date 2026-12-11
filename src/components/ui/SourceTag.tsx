import type { TargetSource } from "../../types";

const LABELS: Record<TargetSource, string> = {
  mcf: "MCF",
  ai: "AI-förslag",
  user: "Eget värde",
};

const STYLES: Record<TargetSource, string> = {
  mcf: "bg-forest-50 text-forest-700 border-forest-200",
  ai: "bg-sky-50 text-sky-800 border-sky-200",
  user: "bg-sand-100 text-ink border-sand-300",
};

/** Shows where a target value comes from. */
export default function SourceTag({ source }: { source: TargetSource }) {
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${STYLES[source]}`}>
      {LABELS[source]}
    </span>
  );
}
