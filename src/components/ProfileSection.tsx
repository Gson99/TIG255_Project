import { useState } from "react";
import { MessageCircleQuestion, Pencil, RotateCcw } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { restartInterview } from "../logic/interview";
import { hasOwnData } from "../logic/quickAnswers";
import { housingText } from "../logic/targets";
import InterviewPanel from "./InterviewPanel";
import ProfileEditor from "./ProfileEditor";

type View = "idle" | "interview" | "edit";

function summaryLines(state: ReturnType<typeof useApp>["state"]): string[] {
  const { household: h, profile: p } = state;
  const lines = [`Hushåll: ${h.adults} ${h.adults === 1 ? "vuxen" : "vuxna"} och ${h.children} barn`];
  if (p.members.length > 0) lines.push(`Grupp: ${p.members.map((m) => m.name || "(namnlös)").join(", ")}`);
  lines.push(`Bostad: ${housingText(h)}${p.floor ? `, våning ${p.floor}` : ""}${p.basement === true ? ", källare" : ""}`);
  if (h.pets) lines.push("Husdjur: ja");
  if (p.resources) lines.push(`Utrustning: ${p.resources}`);
  if (p.existingPlans) lines.push(`Befintliga planer: ${p.existingPlans}`);
  lines.push(state.consent.sensitive ? "Känsliga uppgifter: du har gett samtycke" : "Känsliga uppgifter: sparas inte (inget samtycke)");
  return lines;
}

/** "Kom igång": the interview, and afterwards the profile with an edit form. */
export default function ProfileSection() {
  const { state, update } = useApp();
  const started = hasOwnData(state);
  // New users get the first question at once, without having to find a button (spec 6: the AI starts the interview).
  const [view, setView] = useState<View>(() => (started ? "idle" : "interview"));
  // Started automatically on the first visit: then the page should not jump down to it.
  const [autoStarted, setAutoStarted] = useState(!started);

  if (view === "interview") {
    return (
      <div className="space-y-2">
        <InterviewPanel onClose={() => setView("idle")} scrollIntoView={!autoStarted} />
        {!started && (
          <button type="button" onClick={() => setView("idle")} className="min-h-11 px-1 text-sm text-ink-soft underline underline-offset-2">
            Inte nu – jag vill titta runt först
          </button>
        )}
      </div>
    );
  }

  if (view === "edit") {
    return (
      <div className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
        <ProfileEditor />
        <button type="button" onClick={() => setView("idle")} className="min-h-11 w-full rounded-xl bg-forest-600 font-semibold text-white hover:bg-forest-700">
          Klar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
      {!started ? (
        <>
          <p>Svara på några korta frågor om er grupp och ert hem, så kan Nära räkna ut vad som saknas. Du kan hoppa över vilken fråga som helst.</p>
          <button
            type="button"
            onClick={() => {
              setAutoStarted(false);
              setView("interview");
            }}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-forest-600 font-semibold text-white hover:bg-forest-700"
          >
            <MessageCircleQuestion size={20} aria-hidden="true" /> Kom igång med frågorna
          </button>
        </>
      ) : (
        <>
          <ul className="space-y-1 text-sm">
            {summaryLines(state).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setView("edit")} className="btn-secondary">
              <Pencil size={16} aria-hidden="true" /> Redigera profil och gruppmedlemmar
            </button>
            <button
              type="button"
              onClick={() => {
                if (!state.profile.interviewDone || confirm("Gå igenom frågorna igen? Dina svar finns kvar tills du ändrar dem.")) {
                  update((s) => (s.profile.interviewDone ? restartInterview(s) : s));
                  setView("interview");
                }
              }}
              className="btn-secondary"
            >
              <RotateCcw size={16} aria-hidden="true" /> {state.profile.interviewDone ? "Gör om intervjun" : "Fortsätt intervjun"}
            </button>
          </div>
        </>
      )}
      <p className="text-xs text-ink-soft">
        Uppgifterna sparas på den här enheten. Det du skriver i intervjun med AI skickas också till AI-tjänsten. Du kan ändra eller radera allt när du
        vill, längst ner på fliken Översikt.
      </p>
    </div>
  );
}
