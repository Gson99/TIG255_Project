import { RefreshCw } from "lucide-react";
import { useAi } from "../state/AiContext";
import AiInterview from "./AiInterview";

/**
 * The interview is always done by the AI (skill intervju-profil): Gemini, or Llama locally without internet.
 * There are no scripted questions: without AI the panel says so.
 */
export default function InterviewPanel({ onClose }: { onClose: () => void }) {
  const ai = useAi();

  return (
    <div className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
      {ai.mode === "server" ? (
        <AiInterview adapter={ai.adapter} onClose={onClose} />
      ) : (
        <div className="space-y-2 text-sm" role="status">
          <p className="rounded-lg bg-amber-50 p-3 text-amber-950">
            {ai.status === "checking"
              ? "Letar efter AI …"
              : `Intervjun görs av AI:n via servern (${ai.serverName}, eller Llama lokalt utan internet). Ingen sådan AI är ansluten just nu.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={ai.recheck} className="btn-secondary inline-flex items-center gap-1">
              <RefreshCw size={16} aria-hidden="true" /> Leta efter AI igen
            </button>
            <button type="button" onClick={onClose} className="btn-secondary">
              Stäng
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
