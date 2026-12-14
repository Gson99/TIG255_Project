// Data for the printed plan (spec 7.5). Pure, so it can be tested.
// Phone numbers are only what the group has typed in. The one number the app knows is 112 (acute danger to life).
import { getMyNearestShelters } from "./shelters";
import { analyzeGroupShelters, groupPlaces, placeTitle } from "./groupShelters";
import { getLatestShelterSnapshot } from "./shelterClient";
import { roundMeters, sourceText } from "./shelterGeo";
import { PLAN_TEMPLATE } from "../state/defaultState";
import type { AppState } from "../types";
import { MCF_SHELTER_LINE } from "./plan";

/** MCF's list of who should be on the paper list: family, relatives, neighbours, hospital, municipality, rescue service, power company. */
export const PHONE_ROWS: { id: string; label: string }[] = [
  { id: "familj", label: "Familj" },
  { id: "anhoriga", label: "Anhöriga" },
  { id: "grannar", label: "Grannar" },
  { id: "sjukhus", label: "Sjukhus" },
  { id: "kommun", label: "Kommun" },
  { id: "raddningstjanst", label: "Räddningstjänst" },
  { id: "elbolag", label: "Elbolag" },
];

export const EMERGENCY = { number: "112", text: "Vid akut fara för liv: ring 112." };

export type PrintPhone = { id: string; label: string; name: string; phone: string };
export type PrintLine = { label: string; text: string };

export type PrintData = {
  emergency: typeof EMERGENCY;
  phones: PrintPhone[];
  shelters: { from: string; name: string; meters: number }[];
  /** Where the shelter data comes from, printed under the list. */
  shelterSource: string;
  /** Fixed lines first (MCF), then what the group has decided. */
  planLines: PrintLine[];
  /** Headings the group has not filled in. Printed as "Inte bestämt". */
  undecided: string[];
  /** Free notes from the old plan text, empty if it is still the template. */
  notes: string;
  meetingPlace: string;
  backupPlace: string;
  reasonForPaper: string;
};

/** Real MCF data if the group's places are on the map and the shelters are fetched, otherwise the demo shelters. */
function printShelters(state: AppState): Pick<PrintData, "shelters" | "shelterSource"> {
  const set = getLatestShelterSnapshot(state);
  const infos = set ? analyzeGroupShelters(groupPlaces(state), set.shelters) : [];
  if (set && infos.length > 0) {
    return {
      shelters: infos.flatMap((i) =>
        i.nearest
          ? [
              {
                from: placeTitle(i.place),
                name: [set.source === "exempel" ? "Exempel (inte riktigt)" : "Skyddsrum", i.nearest.shelter.description && set.source === "mcf" ? `fastighet ${i.nearest.shelter.description}` : null, i.nearest.shelter.capacity === null ? null : `${i.nearest.shelter.capacity} platser`]
                  .filter(Boolean)
                  .join(", "),
                meters: roundMeters(i.nearest.meters),
              },
            ]
          : [],
      ),
      shelterSource: `Källa: ${sourceText(set)}. Avstånden är fågelvägen. Appen vet inte om ett skyddsrum är öppet eller i ordning.`,
    };
  }
  return {
    shelters: getMyNearestShelters(state.dayLocationId).map((s) => ({ from: s.from, name: s.shelter.name, meters: s.meters })),
    shelterSource: "Demodata: platserna är fiktiva. Välj vanliga platser på kartan under Min beredskap för riktiga skyddsrum.",
  };
}

export function buildPrintData(state: AppState): PrintData {
  const plan = state.plan;
  const planLines: PrintLine[] = [{ label: "MCF", text: MCF_SHELTER_LINE }];
  const undecided: string[] = [];
  const add = (label: string, text: string) => (text.trim() ? planLines.push({ label, text: text.trim() }) : undecided.push(label));

  add("Vår egen överenskommelse vid flyglarm (gruppens val, inte ett myndighetsråd)", plan.shelterAgreement);
  add("Så säger vi att vi är okej", plan.okayHow);
  add("Om mobilnätet inte fungerar", plan.networkDown);
  const contacts = plan.contacts.filter((c) => c.who.trim() && c.contacts.trim());
  if (contacts.length > 0) {
    planLines.push({
      label: "Vem hör av sig till vem",
      text: contacts.map((c) => `${c.who.trim()} hör av sig till ${c.contacts.trim()}${c.when.trim() ? `, ${c.when.trim()}` : ""}`).join("\n"),
    });
  } else undecided.push("Vem hör av sig till vem");
  add("Om mötesplatsen inte går att nå", plan.ifMeetingUnreachable);
  const duties = plan.responsibilities.filter((r) => r.person.trim() && r.task.trim());
  if (duties.length > 0) planLines.push({ label: "Vem gör vad", text: duties.map((r) => `${r.person.trim()}: ${r.task.trim()}`).join("\n") });
  else undecided.push("Vem gör vad");
  add("Viktiga papper finns", plan.papersLocation);

  return {
    emergency: EMERGENCY,
    phones: PHONE_ROWS.map((r) => ({ ...r, name: state.phoneBook[r.id]?.name ?? "", phone: state.phoneBook[r.id]?.phone ?? "" })),
    ...printShelters(state),
    planLines,
    undecided,
    notes: state.householdPlan.trim() === PLAN_TEMPLATE.trim() ? "" : state.householdPlan.trim(),
    meetingPlace: plan.meetingPlace?.name ?? "",
    backupPlace: plan.backupPlace?.name ?? "",
    reasonForPaper: "Mobilnät och internet kan sluta fungera i en kris (MCF). Förvara listan där alla i gruppen hittar den.",
  };
}
