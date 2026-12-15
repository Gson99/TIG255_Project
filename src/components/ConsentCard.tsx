import { ShieldCheck } from "lucide-react";
import { useAi } from "../state/AiContext";
import { providerDataNote } from "../logic/ai/modes";

type Props = {
  onAccept: () => void;
  onDecline: () => void;
  /** Label for the "no" button. */
  declineLabel?: string;
};

/** Asks for explicit consent before health, special needs or medicine are saved or sent to AI (spec 9). */
export default function ConsentCard({ onAccept, onDecline, declineLabel = "Nej, hoppa över" }: Props) {
  const { serverName } = useAi();
  const dataNote = providerDataNote(serverName);
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4" role="alertdialog" aria-labelledby="consent-h" aria-describedby="consent-d">
      <h3 id="consent-h" className="flex items-center gap-2 font-semibold text-amber-900">
        <ShieldCheck size={18} aria-hidden="true" /> Får vi spara känsliga uppgifter?
      </h3>
      <div id="consent-d" className="mt-2 space-y-2 text-sm text-amber-950">
        <p>
          Uppgifter om hälsa, särskilda behov och receptbelagd medicin är känsliga. Om du säger ja:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Uppgifterna sparas bara på den här enheten.</li>
          <li>De kan skickas till AI-tjänsten du har valt (till exempel {serverName} via servern), när du ber AI om hjälp.</li>
          {dataNote && <li>{dataNote}</li>}
          <li>Du kan ta tillbaka samtycket när du vill. Då raderas uppgifterna.</li>
        </ul>
        <p>Säger du nej sparas och skickas de aldrig. Du kan fortfarande använda appen.</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onAccept} className="min-h-11 rounded-xl bg-forest-600 px-4 font-semibold text-white hover:bg-forest-700">
          Ja, jag samtycker
        </button>
        <button type="button" onClick={onDecline} className="btn-secondary">
          {declineLabel}
        </button>
      </div>
    </div>
  );
}
