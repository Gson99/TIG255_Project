import { parseLabels, type LabelName } from "../../logic/ai/labels";
import AiTag from "./AiTag";
import SourceTag from "./SourceTag";

const OTHER_STYLES: Record<"Ready Together" | "Din grupp", string> = {
  "Ready Together": "bg-amber-50 text-amber-900 border-amber-200",
  "Din grupp": "bg-sand-100 text-ink border-sand-300",
};

function LabelTag({ label }: { label: LabelName }) {
  if (label === "MCF") return <SourceTag source="mcf" />;
  if (label === "AI-förslag") return <AiTag label="AI-förslag" />;
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${OTHER_STYLES[label]}`}>{label}</span>
  );
}

/** Shows answer text and renders [MCF], [Ready Together], [Din grupp] and [AI-förslag] as small tags. */
export default function LabelledText({ text }: { text: string }) {
  return (
    <p className="whitespace-pre-wrap">
      {parseLabels(text).map((seg, i) =>
        seg.type === "text" ? <span key={i}>{seg.text}</span> : <LabelTag key={i} label={seg.label} />,
      )}
    </p>
  );
}
