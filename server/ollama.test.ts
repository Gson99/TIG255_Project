// Den lokala reservmodellen (Llama via Ollama). Inga riktiga anrop: fetch byts mot en låtsasfunktion.
import { afterEach, describe, expect, it } from "vitest";
import { checkLocalModel, OllamaError, runOllamaChat, runOllamaStructured, type OllamaFetch } from "./ollama";
import { getKnowledge } from "./rag";
import { ovningScenarioSchema } from "./schemas";
import type { ToolContext } from "./tools";

const ctx: ToolContext = { profile: { hushall: 2 }, plan: null, map: null, quests: null };
const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

type Call = { url: string; body: Record<string, unknown> };

/** Svarar med `replies` i tur och ordning och sparar vad som skickades. */
function fakeFetch(replies: (object | { status: number; text: string })[]): { fetchFn: OllamaFetch; calls: Call[] } {
  const calls: Call[] = [];
  let i = 0;
  const fetchFn: OllamaFetch = async (url, init) => {
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {} });
    const r = replies[Math.min(i++, replies.length - 1)];
    if ("status" in r && typeof r.status === "number") return new Response(String(r.text), { status: r.status });
    return new Response(JSON.stringify(r), { status: 200 });
  };
  return { fetchFn, calls };
}

describe("checkLocalModel", () => {
  it("väljer den inställda modellen om den finns, annars den första", async () => {
    process.env.OLLAMA_MODEL = "llama3.2:3b";
    const { fetchFn } = fakeFetch([{ models: [{ name: "qwen3:4b" }, { name: "llama3.2:3b" }] }]);
    expect(await checkLocalModel(fetchFn)).toBe("llama3.2:3b");
    const other = fakeFetch([{ models: [{ name: "qwen3:4b" }] }]);
    expect(await checkLocalModel(other.fetchFn)).toBe("qwen3:4b");
  });

  it("ger null om Ollama inte är igång eller saknar modeller", async () => {
    const down: OllamaFetch = async () => {
      throw new TypeError("fetch failed");
    };
    expect(await checkLocalModel(down)).toBeNull();
    expect(await checkLocalModel(fakeFetch([{ models: [] }]).fetchFn)).toBeNull();
  });
});

describe("runOllamaChat", () => {
  const search = getKnowledge().search;

  it("skickar kunskapsutdrag i systemprompten (RAG) och kör verktyg", async () => {
    const { fetchFn, calls } = fakeFetch([
      { message: { content: "", tool_calls: [{ function: { name: "sok_kunskap", arguments: { fraga: "vatten" } } }] } },
      { message: { content: "Ni behöver vatten för en vecka." }, done_reason: "stop" },
    ]);
    const deltas: string[] = [];
    const r = await runOllamaChat({
      model: "llama3.2:3b",
      skill: null,
      messages: [{ role: "user", content: "Hur mycket vatten behöver vi?" }],
      ctx,
      search,
      onText: (d) => deltas.push(d),
      fetchFn,
    });
    expect(r.text).toBe("Ni behöver vatten för en vecka.");
    expect(deltas.join("")).toBe(r.text);
    expect(r.stopReason).toBe("end_turn");
    expect(r.sources.length).toBeGreaterThan(0);
    expect(calls[0].url).toMatch(/\/api\/chat$/);
    const messages = calls[0].body.messages as { role: string; content: string }[];
    expect(messages[0].role).toBe("system");
    expect(Array.isArray(calls[0].body.tools)).toBe(true);
    const second = calls[1].body.messages as { role: string; tool_name?: string }[];
    expect(second.some((m) => m.role === "tool" && m.tool_name === "sok_kunskap")).toBe(true);
  });

  it("svarar utan verktyg om modellen inte kan använda dem", async () => {
    const { fetchFn, calls } = fakeFetch([
      { status: 400, text: '{"error":"model does not support tools"}' },
      { message: { content: "Svar utan verktyg." } },
    ]);
    const r = await runOllamaChat({ model: "m", skill: null, messages: [{ role: "user", content: "Hej" }], ctx, search, fetchFn });
    expect(r.text).toBe("Svar utan verktyg.");
    expect(calls[1].body.tools).toBeUndefined();
  });

  it("ger OllamaError med status 0 när Ollama inte går att nå", async () => {
    const down: OllamaFetch = async () => {
      throw new TypeError("fetch failed");
    };
    const run = runOllamaChat({ model: "m", skill: null, messages: [{ role: "user", content: "Hej" }], ctx, search, fetchFn: down });
    await expect(run).rejects.toBeInstanceOf(OllamaError);
    await expect(run).rejects.toMatchObject({ status: 0 });
  });
});

describe("runOllamaStructured", () => {
  const good = { rubrik: "Flyglarm vid lunch", scenario: "Flyglarmet går.", fragor: ["Var är alla?"] };

  it("skickar schemat som format och validerar svaret", async () => {
    const { fetchFn, calls } = fakeFetch([{ message: { content: JSON.stringify(good) } }]);
    const r = await runOllamaStructured({ model: "m", skill: null, task: "ovning-scenario", input: { scenario: "flyglarm" }, schema: ovningScenarioSchema, ctx, fetchFn });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data).toEqual(good);
    expect(calls[0].body.format).toEqual(ovningScenarioSchema);
  });

  it("underkänner svar med fel format eller som inte är JSON", async () => {
    const wrong = fakeFetch([{ message: { content: JSON.stringify({ rubrik: 1 }) } }]);
    expect((await runOllamaStructured({ model: "m", skill: null, task: "ovning-scenario", input: {}, schema: ovningScenarioSchema, ctx, fetchFn: wrong.fetchFn })).ok).toBe(false);
    const notJson = fakeFetch([{ message: { content: "inte json" } }]);
    expect((await runOllamaStructured({ model: "m", skill: null, task: "ovning-scenario", input: {}, schema: ovningScenarioSchema, ctx, fetchFn: notJson.fetchFn })).ok).toBe(false);
  });

  it("skickar bilder separat och säger till om modellen inte kan läsa bilder", async () => {
    const img = { media_type: "image/jpeg", data: "TWFu" };
    const { fetchFn, calls } = fakeFetch([{ status: 400, text: "model does not support images" }]);
    const r = await runOllamaStructured({ model: "m", skill: null, task: "bostad", input: { typ: "lägenhet", bilder: [img] }, schema: ovningScenarioSchema, ctx, fetchFn });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/bilder/);
    const user = (calls[0].body.messages as { role: string; content: string; images?: string[] }[])[1];
    expect(user.images).toEqual(["TWFu"]);
    expect(user.content).not.toContain("TWFu");
  });
});
