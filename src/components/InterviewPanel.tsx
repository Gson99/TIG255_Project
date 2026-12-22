import { useEffect, useRef, useState } from "react";
import { useAi } from "../state/AiContext";
import AiInterview from "./AiInterview";
import ScriptedInterview from "./ScriptedInterview";

/**
 * The interview. With AI it is a chat (skill intervju-profil). Without AI, or when the user prefers it, the same
 * questions come as fixed questions with big buttons, so the interview always works (persona test 2026-12-17).
 */
export default function InterviewPanel({ onClose, scrollIntoView = true }: { onClose: () => void; scrollIntoView?: boolean }) {
  const ai = useAi();
  const [buttons, setButtons] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // The panel opens further down the page: bring it into view so the first question is seen.
  useEffect(() => {
    if (scrollIntoView) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const useAiChat = ai.mode === "server" && !buttons;

  return (
    <div ref={ref} className="scroll-mt-20 space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
      {ai.status === "checking" ? (
        <p className="text-ink-soft" role="status">
          Förbereder frågorna …
        </p>
      ) : useAiChat ? (
        <AiInterview adapter={ai.adapter} onClose={onClose} onUseButtons={() => setButtons(true)} />
      ) : (
        <>
          {ai.mode === "server" && (
            <button type="button" onClick={() => setButtons(false)} className="text-sm font-medium text-forest-700 underline underline-offset-2">
              Skriv fritt till AI:n i stället
            </button>
          )}
          <ScriptedInterview onClose={onClose} />
        </>
      )}
    </div>
  );
}
