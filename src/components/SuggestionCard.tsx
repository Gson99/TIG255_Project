import type { ReactNode } from "react";
import AiTag from "./ui/AiTag";

type Props = {
  children: ReactNode;
  acceptLabel: string;
  rejectLabel: string;
  onAccept: () => void;
  onReject: () => void;
};

/** AI output that could change data. Nothing changes until the user chooses. */
export default function SuggestionCard({ children, acceptLabel, rejectLabel, onAccept, onReject }: Props) {
  return (
    <div className="feedback-in mt-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3" role="region" aria-label="AI-förslag">
      <AiTag />
      <div className="mt-2">{children}</div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onAccept}
          className="min-h-11 rounded-xl bg-forest-600 px-4 font-semibold text-white hover:bg-forest-700"
        >
          {acceptLabel}
        </button>
        <button type="button" onClick={onReject} className="btn-secondary">
          {rejectLabel}
        </button>
      </div>
    </div>
  );
}
