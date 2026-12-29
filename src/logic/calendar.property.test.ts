// Property tests for the calendar file. Seeded, so a failure can be repeated.
import { describe, expect, it } from "vitest";
import { ACTIVITIES, buildIcs, defaultExerciseTime, escapeText, foldLine, type Activity } from "./calendar";

let seed = 20261229;
const random = (n: number) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 2 ** 32) * n);
};

const CHARS = ["a", "Z", " ", "\t", ";", ",", "\\", ":", "\n", "\r", "å", "Ö", "é", "e\u0301", "–", "€", "漢", "😀", "👨‍👩‍👧", "n"];
const randomText = () => Array.from({ length: random(260) }, () => CHARS[random(CHARS.length)]).join("");

const encoder = new TextEncoder();
const unfold = (s: string) => s.replace(/\r\n /g, "");
/** The reading side of RFC 5545 TEXT. */
const unescape = (s: string) => s.replace(/\\(\\|;|,|n)/g, (_, c) => (c === "n" ? "\n" : c));

/** No line over 75 octets, and every line is valid UTF-8 by itself (no split surrogate pair). */
function expectValidLines(text: string) {
  for (const line of text.split("\r\n")) {
    expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    expect(line).not.toMatch(/\p{Surrogate}/u);
  }
}

describe("foldLine och escapeText", () => {
  it("500 slumpade texter går att få tillbaka", () => {
    for (let i = 0; i < 500; i++) {
      const text = randomText();
      const escaped = escapeText(text);
      expect(escaped).not.toMatch(/[\r\n]/);
      const folded = foldLine(`X:${escaped}`);
      expectValidLines(folded);
      expect(folded.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
      expect(unescape(unfold(folded).slice(2))).toBe(text.replace(/\r\n|\r/g, "\n"));
    }
  });

  it("gränsen 74 till 77 oktetter med 1 till 4 oktetter per tecken", () => {
    for (const char of ["a", "å", "€", "😀"]) {
      for (let pad = 68; pad <= 80; pad++) {
        const text = "x".repeat(pad) + char.repeat(3);
        const folded = foldLine(text);
        expectValidLines(folded);
        expect(unfold(folded)).toBe(text);
      }
    }
  });
});

describe("buildIcs: egenskaper", () => {
  const NOW = new Date(Date.UTC(2026, 11, 29, 23, 59, 59, 999));
  const value = (ics: string, name: string) => unfold(ics).match(new RegExp(`^${name}:(.*)$`, "m"))![1].replace(/\r$/, "");
  const times = ["2027-01-01T00:00", "2027-03-28T01:30", "2027-03-28T02:30", "2027-10-31T02:30", "2027-12-31T23:59", "2028-02-28T23:30", "2028-02-29T23:30"];

  it("CRLF, radlängd, DTEND efter DTSTART med aktivitetens längd", () => {
    const minutes = (s: string) => Date.parse(s.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/, "$1-$2-$3T$4:$5:$6Z")) / 60000;
    for (const activity of ACTIVITIES) {
      for (const at of times) {
        const ics = buildIcs(activity, at, NOW);
        expectValidLines(ics);
        expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
        expect(value(ics, "DTSTART")).toBe(`${at.replace(/[-:]/g, "")}00`);
        expect(value(ics, "DTEND")).toMatch(/^\d{8}T\d{6}$/);
        expect(minutes(value(ics, "DTEND")) - minutes(value(ics, "DTSTART"))).toBe(activity.minutes);
        expect(value(ics, "DTSTAMP")).toBe("20261229T235959Z");
      }
    }
  });

  it("unikt UID för varje aktivitet och tid", () => {
    const uids = ACTIVITIES.flatMap((a) => times.map((at) => value(buildIcs(a, at, NOW), "UID")));
    expect(new Set(uids).size).toBe(uids.length);
  });

  it("en aktivitet med slumpad text går att läsa tillbaka", () => {
    for (let i = 0; i < 100; i++) {
      const activity: Activity = { id: "t", name: randomText(), minutes: 1 + random(3000), description: randomText() };
      const ics = buildIcs(activity, "2027-01-08T18:00", NOW);
      expectValidLines(ics);
      const description = unfold(ics).split("\r\n").find((l) => l.startsWith("DESCRIPTION:"))!;
      expect(unescape(description.slice(12))).toBe(activity.description.replace(/\r\n|\r/g, "\n"));
      expect(unfold(ics).match(/^BEGIN:|\nBEGIN:/g)).toHaveLength(3);
    }
  });

  it("standardtiden är alltid nästa fredag som inte är en helgdag, två år i följd", () => {
    for (let i = 0; i < 731; i++) {
      for (const [h, m] of [[0, 0], [23, 59]]) {
        const now = new Date(2027, 0, 1 + i, h, m);
        const { date } = defaultExerciseTime(now);
        const [y, mo, d] = date.split("-").map(Number);
        expect(new Date(Date.UTC(y, mo - 1, d)).getUTCDay()).toBe(5);
        const days = (Date.UTC(y, mo - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000;
        expect(days >= 1 && days <= 21).toBe(true);
        const holiday = /-(12-24|12-25|12-26|12-31|01-01)$/;
        expect(date).not.toMatch(holiday);
        // Only holidays are skipped.
        for (let back = days - 7; back >= 1; back -= 7) {
          expect(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + back)).toISOString().slice(0, 10)).toMatch(holiday);
        }
      }
    }
  });
});
