import { describe, expect, it } from "vitest";
import { loadChunks } from "./rag/chunks";
import { Bm25Search } from "./rag/search";
import { svenskifiera } from "./rag/svenskifiera";

const chunks = loadChunks();
const search = new Bm25Search(chunks);

describe("chunkning", () => {
  it("skapar chunks från båda källorna med rätt metadata", () => {
    const mcf = chunks.filter((c) => c.source === "MCF");
    const rt = chunks.filter((c) => c.source === "Ready Together");
    expect(mcf.length).toBe(15);
    expect(rt.length).toBe(3);
    expect(mcf.every((c) => c.kind === "källtext" && c.readDate === "2026-12-10")).toBe(true);
    expect(rt.every((c) => c.kind === "sammanfattning" && c.readDate === "2026-12-14")).toBe(true);
  });

  it("tar bort sifferprefix i avsnittsnamn och läser sidans sökväg", () => {
    const vatten = chunks.find((c) => c.source === "MCF" && c.section === "Vatten");
    expect(vatten).toBeDefined();
    expect(vatten?.path).toBe("/vatten/tillgang-till-vatten-i-kris/");
    expect(vatten?.text).not.toMatch(/^Sida:/m);
    expect(chunks.every((c) => !/^\d+\./.test(c.section))).toBe(true);
    const ukraina = chunks.find((c) => c.section.startsWith("Röster från Ukraina"));
    expect(ukraina?.path).toBeNull();
    expect(chunks.find((c) => c.section === "Extra stöd")?.path).toBe("/extra-stod/, /extra-stod/rorelsehindrad/");
  });

  it("har unika id:n", () => {
    expect(new Set(chunks.map((c) => c.id)).size).toBe(chunks.length);
  });

  it("indexerar inte egna kopplingar, saknade källor eller sammanfattningar", () => {
    const all = chunks.map((c) => `${c.section}\n${c.text}`).join("\n");
    expect(all).not.toMatch(/För vårt projekt/);
    expect(all).not.toMatch(/EGNA KOPPLINGAR/);
    expect(all).not.toMatch(/hittade jag INTE/);
    expect(all).not.toMatch(/Det viktigaste på en minut/);
    expect(all).not.toMatch(/Problemet stöds av källan/);
    expect(all).not.toMatch(/Källan stödjer gruppidén/);
    expect(all).not.toMatch(/hopfällda/);
    expect(all).not.toMatch(/^---$/m);
  });

  it("ger Ready Together-chunks utan brittiska namn", () => {
    const text = chunks
      .filter((c) => c.source === "Ready Together")
      .map((c) => c.text)
      .join("\n");
    for (const namn of [
      "Priority Services Register",
      "Local Resilience Forum",
      "Community Risk Register",
      "rest centre",
      "community-led hub",
      "Local Community Action Groups",
      "BBC",
      "4x4 Response",
      "Grenfell",
      "Kensington",
      "Hope Gardens",
      "Snape",
      "Suffolk",
      "Walsham",
      "Lincolnshire",
      "Cumbria",
      "Desmond",
      "Arwen",
      "Northumberland",
      "Gloucestershire",
      "Casa Pueblo",
      "Puerto Rico",
    ]) {
      expect(text.toLowerCase()).not.toContain(namn.toLowerCase());
    }
  });

  it("ger Ready Together-avsnitten svenska namn", () => {
    const sections = chunks.filter((c) => c.source === "Ready Together").map((c) => c.section);
    expect(sections).toEqual(["Förnödenheter", "Människor och kunskaper", "Platser och lokaler"]);
  });

  it("behåller siffrorna i de omskrivna exemplen", () => {
    const text = chunks.filter((c) => c.source === "Ready Together").map((c) => c.text).join("\n");
    expect(text).toContain("211 ton");
    expect(text).toContain("92 lokaler");
    expect(text).toContain("över 40 volontärer");
  });
});

describe("svenskifiera", () => {
  it.each([
    ["*Priority Services Register* = ett gratis brittiskt register. Sårbara kan skriva upp sig.", "I Storbritannien finns ett gratis register. Sårbara kan skriva upp sig."],
    ["skriva upp sig i Priority Services Register", "skriva upp sig i ett register för personer som behöver extra stöd"],
    ["*Rest centre* = ett officiellt tillfälligt boende.", "Ett officiellt tillfälligt boende."],
    ["Öppna inte som officiellt rest centre utan godkännande.", "Öppna inte som officiellt tillfälligt boende utan godkännande."],
    ["till exempel BBC-radio vid strömavbrott", "till exempel radio vid strömavbrott"],
    ["*Community Risk Register* = ett offentligt dokument om risker.", "I Storbritannien finns ett offentligt dokument om risker."],
  ])("skriver om %s", (indata, förväntat) => {
    expect(svenskifiera(indata)).toBe(förväntat);
  });

  it("tar bort Local Resilience Forum och lämnar annan text orörd", () => {
    const ut = svenskifiera(
      "*Local Resilience Forum* = ett lokalt samarbete i England och Wales mellan de som ansvarar för kriser. (Skottland och Nordirland har egna namn.)",
    );
    expect(ut).not.toMatch(/Resilience/);
    expect(ut).not.toMatch(/Skottland/);
    expect(svenskifiera("Vatten och mat i sju dagar.")).toBe("Vatten och mat i sju dagar.");
  });
});

describe("sökning", () => {
  it("ger MCF Vatten först för 'vatten liter'", () => {
    const hits = search.search("vatten liter", 3);
    expect(hits[0].chunk.source).toBe("MCF");
    expect(hits[0].chunk.section).toBe("Vatten");
  });

  it("hittar rätt avsnitt för andra frågor", () => {
    expect(search.search("hur länge ska medicin finnas hemma", 1)[0].chunk.section).toBe("Medicin");
    expect(search.search("flyglarm signal skyddsrum", 3).map((h) => h.chunk.section)).toContain(
      "Utomhusvarning och flyglarm (Hesa Fredrik)",
    );
  });

  it("returnerar tomt när inget matchar", () => {
    expect(search.search("xyzzyqqq", 3)).toEqual([]);
    expect(search.search("", 3)).toEqual([]);
  });
});
