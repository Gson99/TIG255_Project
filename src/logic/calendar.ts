// A planned exercise as a calendar file (.ics, RFC 5545). Pure, so it can be tested.
// Calendars are often synced to a cloud, so the event never contains anything about the household:
// no names, places or supplies. Every text here is fixed.
import { addDays, localDate } from "./exerciseReminder";

export type Activity = {
  id: string;
  name: string;
  minutes: number;
  /** Plain imperative, so that it fits one person as well as a group. */
  description: string;
};

const NOT_AN_ALARM = "Det här är en övning, inte ett larm. Avbryt när som helst.";
const TORCH = "Använd hellre ficklampa än levande ljus.";
/** Also shown on the task card q-mat-utan-el. The app's own wording, not a quote from MCF. */
export const GRILL_WARNING =
  "Använd aldrig grill inomhus, inte heller i garage, i tält eller på inglasad balkong. Den ger kolmonoxid, en giftig gas som varken syns eller luktar.";

export const ACTIVITIES: Activity[] = [
  {
    id: "middag",
    name: "Middag utan el",
    minutes: 60,
    description: [
      NOT_AN_ALARM,
      "Ät middag utan att använda el.",
      "Enklast är mat som inte behöver lagas.",
      TORCH,
      // Stricter than q-mat-utan-el ("helst utomhus"): in an exercise all three are used outdoors.
      "Vid matlagning: laga utomhus, på stormkök, campingkök eller grill. Ställ köket på en plan yta som inte kan brinna och ha något att släcka med.",
      GRILL_WARNING,
    ].join("\n"),
  },
  {
    id: "ficklampa",
    name: "Hitta ficklampan i mörkret",
    minutes: 15,
    description: [NOT_AN_ALARM, "Släck lamporna, gå lugnt och hämta ficklampan.", TORCH].join("\n"),
  },
  {
    id: "utan-mobil",
    name: "En timme utan mobil och internet",
    minutes: 60,
    description: [
      NOT_AN_ALARM,
      "Lägg undan mobilen och internet i en timme. Säg till i förväg till den som kan behöva få tag på er eller dig.",
      "Prova att lyssna på P4 på en radio som går utan el.",
    ].join("\n"),
  },
];

export function findActivity(id: string): Activity | undefined {
  return ACTIVITIES.find((a) => a.id === id);
}

/** Christmas and New Year, when an exercise would hardly be welcome. */
const HOLIDAYS = ["12-24", "12-25", "12-26", "12-31", "01-01"];

/** The first Friday after today that is not a holiday, at 18.00. */
export function defaultExerciseTime(now: Date): { date: string; time: string } {
  const daysAhead = (5 - now.getDay() + 7) % 7 || 7;
  let date = addDays(localDate(now), daysAhead);
  while (HOLIDAYS.includes(date.slice(5))) date = addDays(date, 7);
  return { date, time: "18:00" };
}

/** "fredag 1 januari 2027 kl. 18.00" from "2027-01-01T18:00". */
export function swedishDateTime(at: string): string {
  const [date, time] = at.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(y, m - 1, d).toLocaleDateString("sv-SE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return `${day} kl. ${time.replace(":", ".")}`;
}

export function escapeText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

/** Lines are at most 75 bytes. A following line starts with a space, and a character is never split. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const lines = [""];
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      lines.push(" ");
      bytes = 1;
    }
    lines[lines.length - 1] += char;
    bytes += size;
  }
  return lines.join("\r\n");
}

/** "20270101T180000", a floating local time: 18.00 wherever the calendar is. */
function floating(at: string, addMinutes = 0): string {
  const [y, m, d, h, min] = at.split(/[-T:]/).map(Number);
  // Counted in UTC so that no daylight saving shift can move the time.
  const end = new Date(Date.UTC(y, m - 1, d, h, min + addMinutes));
  return end.toISOString().slice(0, 19).replace(/[-:]/g, "");
}

/** A day before, or an hour before when less than a day is left. Empty when that has passed too. */
function alarm(at: string, title: string, now: Date): string[] {
  const [y, m, d, h, min] = at.split(/[-T:]/).map(Number);
  const hoursLeft = (new Date(y, m - 1, d, h, min).getTime() - now.getTime()) / 3_600_000;
  if (hoursLeft <= 1) return [];
  const trigger = hoursLeft > 24 ? "-P1D" : "-PT1H";
  return ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${title}`, `TRIGGER:${trigger}`, "END:VALARM"];
}

export function buildIcs(activity: Activity, at: string, now: Date): string {
  const title = escapeText(`Övning: ${activity.name}`);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Nara//Ovning//SV",
    "BEGIN:VEVENT",
    // The same plan gives the same id, so downloading it again does not add a second event.
    `UID:ovning-${activity.id}-${floating(at)}@nara`,
    `DTSTAMP:${now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`,
    `DTSTART:${floating(at)}`,
    `DTEND:${floating(at, activity.minutes)}`,
    `SUMMARY:${title}`,
    `DESCRIPTION:${escapeText(activity.description)}`,
    ...alarm(at, title, now),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}
