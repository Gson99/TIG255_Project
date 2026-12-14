import { HeartHandshake, Undo2, WifiOff } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { clearMyOkay, formatOkayTime, markMeOkay, networkReminder, okayRows, toggleMemberOkay } from "../logic/okay";

/** "Jag är okej" (spec 7.2). The group's view is SIMULATED: nothing is sent to anyone. */
export default function OkayCard() {
  const { state, update } = useApp();
  const rows = okayRows(state);
  const reminder = networkReminder(state);
  const me = state.okay.me;
  const hasMembers = state.profile.members.length > 0;

  return (
    <div className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4 shadow-sm">
      <button
        type="button"
        onClick={() => update((s) => markMeOkay(s))}
        className="flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-forest-600 text-xl font-semibold text-white hover:bg-forest-700"
      >
        <HeartHandshake size={26} aria-hidden="true" /> Jag är okej
      </button>

      <div aria-live="polite">
        {me ? (
          <p className="flex flex-wrap items-center gap-2 text-forest-800">
            Din status: <strong>Jag är okej</strong>, {formatOkayTime(me)}.
            <button type="button" onClick={() => update((s) => clearMyOkay(s))} className="inline-flex min-h-11 items-center gap-1 text-sm underline underline-offset-2">
              <Undo2 size={14} aria-hidden="true" /> Ta bort
            </button>
          </p>
        ) : (
          <p className="text-ink-soft">Tryck på knappen så ser gruppen att du är okej.</p>
        )}
      </div>

      <p className="rounded-lg bg-sand-100 p-2 text-sm">
        <strong>Simulerad delning.</strong> Ingenting skickas till någon. Statusen sparas bara på den här enheten, och gruppen nedan är demodata.
      </p>

      <div>
        <h3 className="mb-1 font-semibold">Gruppens status</h3>
        {!hasMembers && <p className="mb-2 text-sm text-ink-soft">Lägg till gruppmedlemmar i profilen under Min beredskap, så syns de här.</p>}
        <ul className="space-y-1">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-paper p-2">
              <span>
                <span className="font-medium">{r.name}</span>{" "}
                <span className={r.at ? "text-forest-800" : "text-ink-soft"}>{r.at ? `Jag är okej, ${formatOkayTime(r.at)}` : "Ingen status än"}</span>
              </span>
              {!r.isMe && (
                <button type="button" onClick={() => update((s) => toggleMemberOkay(s, r.id))} className="btn-secondary shrink-0 text-sm">
                  {r.at ? "Ta bort (demo)" : "Visa som okej (demo)"}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      <p className={`flex items-start gap-2 rounded-lg p-2 text-sm ${reminder.hasPlan ? "bg-forest-50 text-forest-900" : "bg-amber-50 text-amber-900"}`}>
        <WifiOff size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {reminder.text}
      </p>
    </div>
  );
}
