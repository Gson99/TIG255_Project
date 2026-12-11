import { Sparkles } from "lucide-react";

/** Marks content that came from the AI. */
export default function AiTag({ label = "AI-förslag" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800">
      <Sparkles size={12} aria-hidden="true" /> {label}
    </span>
  );
}
