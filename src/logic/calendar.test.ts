import { describe, expect, it } from "vitest";
import { ACTIVITIES, buildIcs, defaultExerciseTime, escapeText, findActivity, foldLine, swedishDateTime } from "./calendar";

const NOW = new Date(Date.UTC(2026, 11, 29, 11, 30, 5));
const bytes = (s: string) => new TextEncoder().encode(s).length;
/** Removes the folding, as a calendar does when it reads the file. */
const unfold = (s: string) => s.replace(/\r\n /g, "");

describe("foldLine", () => {
  it("lämnar korta rader", () => {
    expect(foldLine("a".repeat(75))).toBe("a".repeat(75));
  });

  it("räknar bytes och delar aldrig ett tecken", () => {
    for (const text of ["å".repeat(200), "a" + "äö".repeat(100), "😀".repeat(50), "x".repeat(76)]) {
      const folded = foldLine(text);
      for (const line of folded.split("\r\n")) expect(bytes(line)).toBeLessThanOrEqual(75);
      expect(unfold(folded)).toBe(text);
    }
  });
});

describe("escapeText", () => {
  it("skyddar \\ ; , och radbrytning", () => {
    expect(escapeText("a\\b;c,d\ne\r\nf")).toBe("a\\\\b\\;c\\,d\\ne\\nf");
  });
});

describe("buildIcs", () => {
  const ics = buildIcs(findActivity("middag")!, "2027-01-08T18:00", NOW);
  const text = unfold(ics);

  it("har delarna som RFC 5545 kräver, med CRLF", () => {
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
    for (const line of ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:", "UID:", "DTSTAMP:20261229T113005Z", "DTSTART:20270108T180000\r\n", "DTEND:20270108T190000\r\n", "SUMMARY:Övning: Middag utan el", "BEGIN:VALARM", "TRIGGER:-P1D"]) {
      expect(text).toContain(line);
    }
    for (const line of ics.split("\r\n")) expect(bytes(line)).toBeLessThanOrEqual(75);
  });

  it("händelse över midnatt får nästa datum, även över årsskiftet", () => {
    const late = buildIcs(findActivity("middag")!, "2026-12-31T23:30", NOW);
    expect(late).toContain("DTSTART:20261231T233000");
    expect(late).toContain("DTEND:20270101T003000");
  });

  it("alla aktiviteter säger att det är en övning och innehåller inget om hushållet", () => {
    for (const activity of ACTIVITIES) {
      const out = unfold(buildIcs(activity, "2027-01-08T18:00", NOW));
      expect(out).toContain("SUMMARY:Övning: ");
      expect(out).toContain("Det här är en övning");
      expect(out).not.toMatch(/liter|barn|husdjur|LOCATION|ATTENDEE|ORGANIZER|GEO:/i);
    }
  });
});

describe("säkerhetsraderna", () => {
  const middag = unfold(buildIcs(findActivity("middag")!, "2027-01-08T18:00", NOW)).replace(/\\,/g, ",");

  it("middag utan el varnar för grill inomhus och kolmonoxid", () => {
    expect(middag).toContain("Använd aldrig grill inomhus, inte heller i garage, i tält eller på inglasad balkong.");
    expect(middag).toContain("kolmonoxid");
    expect(middag).toContain("laga utomhus, på stormkök, campingkök eller grill");
    expect(middag).toContain("Enklast är mat som inte behöver lagas.");
    expect(middag).not.toContain("MCF");
  });
});

describe("kalenderlarmet", () => {
  const now = new Date(2027, 0, 7, 18, 0);
  const trigger = (at: string) => buildIcs(findActivity("middag")!, at, now).match(/TRIGGER:(\S+)/)?.[1] ?? null;

  it.each([
    ["2027-01-08T18:01", "-P1D"],
    ["2027-01-08T18:00", "-PT1H"],
    ["2027-01-07T19:01", "-PT1H"],
    ["2027-01-07T19:00", null],
    ["2027-01-07T18:30", null],
  ])("%s ger %s", (at, expected) => {
    expect(trigger(at)).toBe(expected);
  });
});

describe("datum och tid", () => {
  it.each([
    [new Date(2026, 11, 29, 12), "2027-01-08"], // tisdag: nyårsdagen hoppas över
    [new Date(2027, 0, 1, 8), "2027-01-08"], // fredag: nästa vecka
    [new Date(2027, 0, 2, 8), "2027-01-08"], // lördag
    [new Date(2026, 11, 20, 8), "2027-01-08"], // juldagen och nyårsdagen
    [new Date(2027, 11, 20, 8), "2028-01-07"], // julafton och nyårsafton
    [new Date(2027, 1, 1, 8), "2027-02-05"],
  ])("standard är nästa fredag 18.00", (now, date) => {
    expect(defaultExerciseTime(now)).toEqual({ date, time: "18:00" });
  });

  it("datum på svenska", () => {
    expect(swedishDateTime("2027-01-08T18:00")).toBe("fredag 8 januari 2027 kl. 18.00");
  });
});
