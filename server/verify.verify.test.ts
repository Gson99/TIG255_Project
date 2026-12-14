import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { AI_DIR, KNOWLEDGE_DIR } from "./config";
import { loadBasePrompt } from "./skills";
import { getKnowledge } from "./rag";
import { chunkMarkdown, KNOWLEDGE_FILES, loadChunks } from "./rag/chunks";
import { runChat, runStructured, REFUSAL_MESSAGE, type ClaudeClient } from "./claude";
import { buildSystem } from "./prompt";
import { NO_HITS_TEXT } from "./tools";
import type { ToolContext } from "./tools";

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
  it("cache_control bara på block 1", () => {
    const sys = buildSystem({ skill: "gruppplan", profile: profA });
    expect(sys).toHaveLength(2);
    expect(sys[0].cache_control).toEqual({ type: "ephemeral" });
    expect(sys[1].cache_control).toBeUndefined();
    expect("cache_control" in sys[1]).toBe(false);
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

type Msg = Awaited<ReturnType<ClaudeClient["create"]>>;
function mock(replies: { stop: string; content: unknown[] }[]) {
  const calls: any[] = [];
  let i = 0;
  const client: ClaudeClient = {
    stream(params) {
      calls.push(JSON.parse(JSON.stringify(params)));
      const r = replies[i++];
      if (!r) throw new Error("för många anrop");
      return { on: () => {}, abort: () => {}, finalMessage: async () => ({ stop_reason: r.stop, content: r.content }) as unknown as Msg };
    },
    create: vi.fn(async (params) => {
      calls.push(JSON.parse(JSON.stringify(params)));
      const r = replies[i++];
      return { stop_reason: r.stop, content: r.content } as unknown as Msg;
    }),
  };
  return { client, calls };
}
const ctx: ToolContext = { profile: { a: 1 }, plan: null, map: null, quests: null };
const { search: S, chunks: C } = getKnowledge();
const system = buildSystem({ skill: null, profile: null, chunks: C });
const base = (client: ClaudeClient) => ({
  client, model: "m", system, messages: [{ role: "user" as const, content: "hej" }], ctx, search: S, effort: "low" as const,
});

describe("4. Verktygsloopen", () => {
  it("refusal: inga verktyg körs, stopReason refusal", async () => {
    const { client, calls } = mock([
      { stop: "refusal", content: [{ type: "tool_use", id: "t1", name: "uppdatera_profil", input: { andringar: "{}" } }] },
    ]);
    const r = await runChat(base(client));
    expect(r.stopReason).toBe("refusal");
    expect(r.proposals).toEqual([]);
    expect(r.sources).toEqual([]);
    expect(calls).toHaveLength(1);
  });
  it("refusal: svenskt meddelande finns att visa (REFUSAL_MESSAGE) och runStructured returnerar det", async () => {
    expect(REFUSAL_MESSAGE).toMatch(/AI:n kunde inte svara/);
    const { client } = mock([{ stop: "refusal", content: [] }]);
    const r = await runStructured({ client, model: "m", skill: null, task: "x", input: {}, schema: { type: "object" }, ctx, search: S });
    expect(r).toEqual({ ok: false, code: "refusal", message: REFUSAL_MESSAGE });
  });
  it("refusal i chatt: text är tom/ingen verktygskörning (kontrollera att svenskt meddelande ges)", async () => {
    const { client } = mock([{ stop: "refusal", content: [] }]);
    const r = await runChat(base(client));
    // Servern (index.ts) ska kunna skicka ett svenskt meddelande vid refusal
    const idx = fs.readFileSync(path.join(__dirname, "index.ts"), "utf8");
    expect(r.stopReason).toBe("refusal");
    expect(idx).toContain("REFUSAL_MESSAGE");
  });
  it("max_tokens: inga verktyg körs", async () => {
    const { client, calls } = mock([
      { stop: "max_tokens", content: [{ type: "tool_use", id: "t1", name: "skapa_quest", input: { titel: "a", beskrivning: "b", kalla: "MCF", kopplad_brist: "" } }] },
    ]);
    const r = await runChat(base(client));
    expect(r.stopReason).toBe("max_tokens");
    expect(r.proposals).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(r.text).toMatch(/avkortat/);
  });
  it("tool_use: alla tool_result i ETT user-meddelande, i ordning", async () => {
    const { client, calls } = mock([
      { stop: "tool_use", content: [
        { type: "text", text: "Jag söker." },
        { type: "tool_use", id: "a", name: "sok_kunskap", input: { fraga: "vatten" } },
        { type: "tool_use", id: "b", name: "hamta_profil", input: {} },
        { type: "tool_use", id: "c", name: "okant", input: {} },
      ] },
      { stop: "end_turn", content: [{ type: "text", text: "Klart" }] },
    ]);
    const r = await runChat(base(client));
    expect(r.stopReason).toBe("end_turn");
    expect(calls).toHaveLength(2);
    const msgs = calls[1].messages;
    expect(msgs.map((m: any) => m.role)).toEqual(["user", "assistant", "user"]);
    const last = msgs[2];
    expect(Array.isArray(last.content)).toBe(true);
    expect(last.content.map((b: any) => b.tool_use_id)).toEqual(["a", "b", "c"]);
    expect(last.content.every((b: any) => b.type === "tool_result")).toBe(true);
    expect(last.content[2].is_error).toBe(true);
    expect(r.sources.length).toBeGreaterThan(0);
  });
  it("anropsparametrar: betas, fallbacks, effort; inte thinking/temperature/tool_choice", async () => {
    const { client, calls } = mock([
      { stop: "tool_use", content: [{ type: "tool_use", id: "a", name: "hamta_plan", input: {} }] },
      { stop: "end_turn", content: [{ type: "text", text: "ok" }] },
    ]);
    await runChat({ ...base(client), effort: "medium" });
    for (const p of calls) {
      expect(p.betas).toContain("server-side-fallback-2026-07-01");
      expect(p.fallbacks).toBe("default");
      expect(p.output_config.effort).toBe("medium");
      expect(p).not.toHaveProperty("thinking");
      expect(p).not.toHaveProperty("temperature");
      expect(p).not.toHaveProperty("top_p");
      expect(p).not.toHaveProperty("top_k");
      expect(p).not.toHaveProperty("tool_choice");
      expect(p.system[0].cache_control).toEqual({ type: "ephemeral" });
    }
  });
  it("runStructured: samma parametrar", async () => {
    const { client, calls } = mock([{ stop: "end_turn", content: [{ type: "text", text: "{}" }] }]);
    await runStructured({ client, model: "m", skill: null, task: "x", input: {}, schema: { type: "object" }, ctx, search: S });
    const p = calls[0];
    expect(p.betas).toContain("server-side-fallback-2026-07-01");
    expect(p.fallbacks).toBe("default");
    expect(p.output_config.effort).toBeDefined();
    expect(p).not.toHaveProperty("thinking");
    expect(p).not.toHaveProperty("temperature");
    expect(p).not.toHaveProperty("tool_choice");
  });
  it("loop-gräns stoppar oändlig verktygsloop", async () => {
    const rep = Array.from({ length: 3 }, (_, k) => ({ stop: "tool_use", content: [{ type: "tool_use", id: `x${k}`, name: "hamta_plan", input: {} }] }));
    const { client, calls } = mock(rep);
    const r = await runChat({ ...base(client), maxTurns: 3 });
    expect(r.stopReason).toBe("tool_loop_limit");
    expect(calls).toHaveLength(3);
  });
  it("SDK-fel mappas till svenska typade koder", async () => {
    const { describeError } = await import("./claude");
    expect(describeError(new Anthropic.AuthenticationError(401, {}, "x", new Headers())).code).toBe("no_key");
    expect(describeError(new Error("boom")).code).toBe("api_error");
  });
});
