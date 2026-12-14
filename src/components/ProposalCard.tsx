import { useApp } from "../state/AppStateContext";
import type { ProposalItem } from "../types";
import { applyProposal, previewProposal } from "../logic/proposals";
import SuggestionCard from "./SuggestionCard";

type Props = {
  item: ProposalItem;
  onDecide: (status: "accepted" | "rejected") => void;
};

/** One AI proposal (profile change or new quest). Nothing is saved until the user approves. */
export default function ProposalCard({ item, onDecide }: Props) {
  const { state, update } = useApp();
  const { proposal, status } = item;
  if (status === "accepted") return <p className="mt-2 text-sm text-forest-800">Förslaget är sparat.</p>;
  if (status === "rejected") return <p className="mt-2 text-sm text-ink-soft">Förslaget avvisades. Inget ändrades.</p>;

  const preview = previewProposal(state, proposal);
  if (!preview.canApply && preview.ignored.length === 0) return null;

  return (
    <SuggestionCard
      acceptLabel={proposal.tool === "skapa_quest" ? "Lägg till uppgiften" : "Spara ändringarna"}
      rejectLabel="Nej tack"
      onAccept={() => {
        update((s) => applyProposal(s, proposal).state);
        onDecide("accepted");
      }}
      onReject={() => onDecide("rejected")}
    >
      <p className="font-medium">{preview.title}</p>
      {preview.lines.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
          {preview.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
      {proposal.tool === "skapa_quest" && typeof proposal.input.beskrivning === "string" && (
        <p className="mt-1 text-sm">{proposal.input.beskrivning}</p>
      )}
      {preview.ignored.map((l) => (
        <p key={l} className="mt-1 text-sm text-ink-soft">
          {l}
        </p>
      ))}
    </SuggestionCard>
  );
}
