import { useContext } from "react";
import { AppContext } from "../../state/AppStateContext";
import { isSolo } from "../../logic/solo";
import AiTag from "./AiTag";
import SourceTag from "./SourceTag";

/**
 * Source label for tips and summaries: MCF, Ready Together (a British source), an own suggestion or the group's own data.
 * "AI-förslag" from the app's own rules is shown as "Förslag från Nära", so that only real AI output carries the AI tag
 * (persona test 2026-12-17). Pass fromAi when the text was written by the AI.
 */
export default function SourceLabelTag({ label, fromAi = false }: { label: "MCF" | "Ready Together" | "AI-förslag" | "Din grupp"; fromAi?: boolean }) {
  // useContext directly, so the tag also works outside the app (tests).
  const app = useContext(AppContext);
  const solo = app ? isSolo(app.state) : false;
  if (label === "MCF") return <SourceTag source="mcf" />;
  if (label === "AI-förslag" && fromAi) return <AiTag label="AI-förslag" />;
  if (label === "AI-förslag") {
    return <span className="inline-block rounded-full border border-sand-300 bg-sand-100 px-2 py-0.5 text-xs font-medium">Förslag från Nära</span>;
  }
  if (label === "Din grupp") {
    return <span className="inline-block rounded-full border border-sand-300 bg-sand-100 px-2 py-0.5 text-xs font-medium">{solo ? "Dina uppgifter" : "Din grupp"}</span>;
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
