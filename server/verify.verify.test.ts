import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AI_DIR, KNOWLEDGE_DIR } from "./config";
import { loadBasePrompt } from "./skills";
import { getKnowledge } from "./rag";
import { chunkMarkdown, KNOWLEDGE_FILES, loadChunks } from "./rag/chunks";
import { buildSystem } from "./prompt";
import { NO_HITS_TEXT } from "./tools";

const chunks = loadChunks();
const norm = (s: string) => s.replace(/\*+/g, "").replace(/\s+/g, " ").trim().toLowerCase();

function excludedSentences(markdown: string): string[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let on = false;
  for (const l of lines) {
    if (/^##\s/.test(l)) {
      on = /^##\s+(För vårt projekt|Det här hittade jag INTE hos MCF|Det viktigaste på en minut)/.test(l);
      continue;
    }
    if (!on) continue;
    const t = norm(l.replace(/^\s*(?:[-*]|\d+\.)\s+/, ""));
    for (const s of t.split(/(?<=[.!?])\s+/)) if (s.length >= 25) out.push(s);
  }
  return out;
}

describe("1. RAG-innehåll", () => {
  it("har chunks från båda källorna", () => {
    expect(chunks.some((c) => c.source === "MCF")).toBe(true);
    expect(chunks.some((c) => c.source === "Ready Together")).toBe(true);
  });

  for (const spec of KNOWLEDGE_FILES) {
    it(`inga meningar från uteslutna delar i chunks (${spec.file})`, () => {
      const md = fs.readFileSync(path.join(KNOWLEDGE_DIR, spec.file), "utf8");
      const sentences = excludedSentences(md);
      expect(sentences.length).toBeGreaterThan(3);
      const all = chunks.map((c) => norm(c.text + " " + c.section));
      const leaks = sentences.filter((s) => all.some((t) => t.includes(s)));
      expect(leaks).toEqual([]);
    });
  }

  it("rubrikerna för uteslutna delar förekommer inte i chunks", () => {
    for (const c of chunks) {
      expect(c.text).not.toMatch(/EGNA KOPPLINGAR|hittade jag INTE|viktigaste på en minut/i);
      expect(c.section).not.toMatch(/För vårt projekt|INTE hos MCF|på en minut/i);
    }
  });

  it("Ready Together-chunks har kind sammanfattning, MCF källtext", () => {
    for (const c of chunks) {
      expect(c.kind).toBe(c.source === "Ready Together" ? "sammanfattning" : "källtext");
    }
  });

  const BANNED = [
    /Priority Services Register/i, /Local Resilience Forum/i, /Community Risk Register/i, /rest centre/i,
    /Local Community Action/i, /community-led/i, /Grenfell/i, /Kensington/i, /Suffolk/i, /Snape/i, /Walsham/i,
    /Lincolnshire/i, /Cumbria/i, /Northumberland/i, /Gloucestershire/i, /Desmond/, /Arwen/, /\bLondon\b/i,
    /Puerto Rico/i, /4x4 Response/i, /BBC/, /Hope Gardens/i,
  ];

  it("inga brittiska namn/platser i någon chunk (text, section, path)", () => {
    for (const c of chunks) {
      for (const re of BANNED) {
        expect(`${c.section}\n${c.text}\n${c.path ?? ""}`, `chunk ${c.id} matchar ${re}`).not.toMatch(re);
      }
    }
  });

  // ai/systemprompt.md är en ordagrann kopia av specens avsnitt 3 och får inte ändras. Den nämner de brittiska
  // namnen bara som förbud ("använd inte namnet"). Därför kontrolleras bas-prompten för sig (identisk med filen)
  // och förbudslistan körs bara på det som kommer efter den: verktygsreglerna och kunskapsbasen.
  it("inga brittiska namn i systemprompt block 1 efter bas-prompten, och bas-prompten är oförändrad", () => {
    const [b1] = buildSystem({ skill: null, profile: null });
    const base = loadBasePrompt();
    expect(base).toBe(fs.readFileSync(path.join(AI_DIR, "systemprompt.md"), "utf8").replace(/\r\n/g, "\n").trim());
    expect(b1.text.startsWith(base)).toBe(true);
    const rest = b1.text.slice(base.length);
    expect(rest.length).toBeGreaterThan(1000);
    for (const re of BANNED) {
      const m = re.exec(rest);
      expect(m, `block 1 (efter bas-prompten) innehåller ${re}: ...${m ? rest.slice(Math.max(0, m.index - 80), m.index + 80) : ""}`).toBeNull();
    }
  });

  it("chunkMarkdown ignorerar allt utom Från källan", () => {
    const md = "# T\n## Det viktigaste på en minut\n### 1. Falsk\nhemligt\n## Från källan\n### 1. Vatten\nSida: /v/\nTre liter.\n## För vårt projekt\n### 2. Egen\negen text";
    const r = chunkMarkdown(md, { source: "MCF", readDate: "x", kind: "källtext" });
    expect(r).toHaveLength(1);
    expect(r[0].text).toBe("Tre liter.");
    expect(r[0].path).toBe("/v/");
  });
});

describe("2. Sökning", () => {
  const { search } = getKnowledge();
  const cases: [string, RegExp][] = [
    ["hur mycket vatten behöver vi", /vatten/i],
    ["vad gör jag vid flyglarm", /flyglarm|utomhusvarning/i],
    ["kontanter", /kontanter|betalning/i],
    ["medicin", /medicin/i],
    ["hur värmer vi oss om elen går", /värme/i],
    ["skyddsrum", /skyddsrum/i],
    ["hur länge ska maten räcka", /^Mat$/],
    ["brandvarnare", /brandsäkerhet/i],
    ["vad gör jag vid flyglarm", /^Utomhusvarning och flyglarm/],
    ["hur värmer vi oss om elen går", /^Värme$/],
  ];
  for (const [q, re] of cases) {
    it(`"${q}" ger relevant MCF-avsnitt först`, () => {
      const hits = search.search(q, 4);
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0].chunk.section, `topp: ${hits.map((h) => h.chunk.source + ":" + h.chunk.section).join(" | ")}`).toMatch(re);
      expect(hits[0].chunk.source).toBe("MCF");
    });
  }
  it("fråga utan träff ger tom lista", () => {
    expect(search.search("xyzzy qwertyuiop blorf", 4)).toEqual([]);
  });
  it("tom fråga och bara stoppord ger tom lista, kraschar inte", () => {
    expect(search.search("", 4)).toEqual([]);
    expect(search.search("och det är", 4)).toEqual([]);
  });
  it("k respekteras", () => {
    expect(search.search("vatten mat värme", 2).length).toBeLessThanOrEqual(2);
  });
  it("sok_kunskap utan träff returnerar NO_HITS_TEXT", async () => {
    const { executeTool, emptyToolState } = await import("./tools");
    const r = executeTool("sok_kunskap", { fraga: "xyzzy qwertyuiop" }, { profile: null, plan: null, map: null, quests: null }, search, emptyToolState());
    expect(r.content).toBe(NO_HITS_TEXT);
    expect(r.isError).toBe(false);
  });
});

describe("3. buildSystem", () => {
  const profA = { b: 1, a: { z: 1, y: [{ q: 1, p: 2 }] }, c: "x" };
  const profB = { c: "x", a: { y: [{ p: 2, q: 1 }], z: 1 }, b: 1 };
  it("block 1 är byte-identiskt mellan skills och profiler", () => {
    const ref = buildSystem({ skill: null, profile: null })[0].text;
    for (const skill of ["intervju-profil", "gruppplan", "krisovning", "bostadsanalys"] as const) {
      expect(buildSystem({ skill, profile: profA })[0].text).toBe(ref);
    }
    expect(buildSystem({ skill: null, profile: { helt: "annan" } })[0].text).toBe(ref);
  });
  it("profil-JSON har sorterade nycklar; olika nyckelordning ger identiskt block 2", () => {
    const a = buildSystem({ skill: null, profile: profA })[1].text;
    const b = buildSystem({ skill: null, profile: profB })[1].text;
    expect(a).toBe(b);
    expect(a.indexOf('"a"')).toBeLessThan(a.indexOf('"b"'));
    expect(a.indexOf('"b"')).toBeLessThan(a.indexOf('"c"'));
  });
  it("block 1 innehåller inga datum/tider/profil", () => {
    const t = buildSystem({ skill: null, profile: { hemlig: "ZZZ" } })[0].text;
    expect(t).not.toContain("ZZZ");
    expect(t).not.toMatch(/\b20\d\d-\d\d-\d\dT\d\d:\d\d/);
  });
  it("null-profil ger text, inte krasch", () => {
    expect(buildSystem({ skill: null, profile: undefined })[1].text).toContain("Ingen profil");
  });
});
