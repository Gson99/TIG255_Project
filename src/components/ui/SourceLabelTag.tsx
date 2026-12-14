import AiTag from "./AiTag";
import SourceTag from "./SourceTag";

/** Source label for tips and summaries: MCF, Ready Together (a British source), AI-förslag or the group's own data. */
export default function SourceLabelTag({ label }: { label: "MCF" | "Ready Together" | "AI-förslag" | "Din grupp" }) {
  if (label === "MCF") return <SourceTag source="mcf" />;
  if (label === "AI-förslag") return <AiTag label="AI-förslag" />;
  if (label === "Din grupp") {
    return <span className="inline-block rounded-full border border-sand-300 bg-sand-100 px-2 py-0.5 text-xs font-medium">Din grupp</span>;
  }
  return (
    <span
      title="Ready Together (brittisk källa, sammanfattning)"
      aria-label="Ready Together (brittisk källa, sammanfattning)"
      className="inline-block rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900"
    >
      Ready Together
    </span>
  );
}
