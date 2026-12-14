import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { buildUserContent, describeError, effortForSkill, runChat, runStructured, splitImages, type ClaudeClient } from "./claude";
import { buildSystem } from "./prompt";
import { getKnowledge } from "./rag";
import { STRUCTURED_TASKS } from "./schemas";
import type { ToolContext } from "./tools";

type Msg = Awaited<ReturnType<ClaudeClient["create"]>>;

/** Bygger ett minimalt svar. Cast eftersom testet bara fyller i fälten koden läser. */
function reply(stop_reason: string, content: unknown[], text?: string, events?: (string | { type: string })[]) {
  return { message: { stop_reason, content } as unknown as Msg, text, events };
}

/** Mockad klient: varje anrop till stream() tar nästa förberedda svar. Inga nätverksanrop. */
function mockClient(replies: ReturnType<typeof reply>[]) {
  const calls: Parameters<ClaudeClient["stream"]>[0][] = [];
  const aborted = { count: 0 };
  let i = 0;
  const client: ClaudeClient = {
    stream(params) {
      calls.push(JSON.parse(JSON.stringify(params)));
      const r = replies[i++];
      if (!r) throw new Error("För många anrop i mocken");
      const listeners: Record<string, (arg: never) => void> = {};
      return {
        on: (event: string, l: (arg: never) => void) => {
          listeners[event] = l;
        },
        abort: () => {
          aborted.count++;
        },
        finalMessage: async () => {
          if (r.text) (listeners.text as (d: string) => void)?.(r.text);
          for (const e of r.events ?? []) {
            if (typeof e === "string") (listeners.text as (d: string) => void)?.(e);
            else (listeners.contentBlock as (b: { type: string }) => void)?.(e);
          }
          return r.message;
        },
      } as ReturnType<ClaudeClient["stream"]>;
    },
    create: vi.fn(async () => {
      const r = replies[i++];
      if (!r) throw new Error("För många anrop i mocken");
      return r.message;
    }),
  };
  return { client, calls, aborted };
}

const { search, chunks } = getKnowledge();
const ctx: ToolContext = { profile: { medlemmar: [] }, plan: null, map: null, quests: null };
const system = buildSystem({ skill: null, profile: null, chunks });

function settings(client: ClaudeClient, onText?: (d: string) => void) {
  return {
    client,
    model: "claude-opus-5-5",
    system,
    messages: [{ role: "user" as const, content: "Hur mycket vatten behöver vi?" }],
    ctx,
    search,
    effort: "low" as const,
    onText,
  };
}

const toolUse = (name: string, input: unknown, id = "tu_1") => ({ type: "tool_use", id, name, input });

describe("runChat", () => {
  it("kör verktyg vid tool_use och avslutar vid end_turn", async () => {
    const { client, calls } = mockClient([
      reply("tool_use", [{ type: "text", text: "Jag söker." }, toolUse("sok_kunskap", { fraga: "vatten liter" })], "Jag söker."),
      reply("end_turn", [{ type: "text", text: "3–5 liter (MCF, Vatten)." }], "3–5 liter (MCF, Vatten)."),
    ]);
    const deltas: string[] = [];
    const result = await runChat(settings(client, (d) => deltas.push(d)));

    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("Jag söker.\n\n3–5 liter (MCF, Vatten).");
    expect(deltas.join("")).toBe(result.text);
    expect(result.sources[0]).toMatchObject({ source: "MCF", section: "Vatten" });
    expect(calls).toHaveLength(2);

    // Andra anropet innehåller assistantens tool_use och ETT user-meddelande med tool_result.
    const msgs = calls[1].messages;
    expect(msgs).toHaveLength(3);
    expect(msgs[1].role).toBe("assistant");
    const resultMsg = msgs[2];
    expect(resultMsg.role).toBe("user");
    const blocks = resultMsg.content as { type: string; tool_use_id: string; content: string }[];
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: "tool_result", tool_use_id: "tu_1" });
    expect(blocks[0].content).toContain("[MCF | Vatten");
  });

  it("skickar rätt parametrar", async () => {
    const { client, calls } = mockClient([reply("end_turn", [{ type: "text", text: "Hej" }], "Hej")]);
    await runChat(settings(client));
    const p = calls[0] as unknown as Record<string, unknown>;
    expect(p.model).toBe("claude-opus-5-5");
    expect(p.betas).toEqual(["server-side-fallback-2026-07-01"]);
    expect(p.fallbacks).toBe("default");
    expect(p.output_config).toEqual({ effort: "low" });
    expect(p).not.toHaveProperty("thinking");
    expect(p).not.toHaveProperty("temperature");
    expect(p).not.toHaveProperty("tool_choice");
    expect((p.tools as unknown[]).length).toBe(7);
    expect((p.messages as { role: string }[]).at(-1)?.role).toBe("user");
  });

  it("samlar förslag från uppdatera_* och skapa_quest", async () => {
    const { client } = mockClient([
      reply("tool_use", [
        toolUse("skapa_quest", { titel: "T", beskrivning: "B", kalla: "MCF", kopplad_brist: "" }, "a"),
        toolUse("uppdatera_plan", { andringar: '{"motesplats":"Torget"}' }, "b"),
      ]),
      reply("end_turn", [{ type: "text", text: "Klart." }], "Klart."),
    ]);
    const result = await runChat(settings(client));
    expect(result.proposals.map((p) => p.tool)).toEqual(["skapa_quest", "uppdatera_plan"]);
  });

  it("stoppar vid refusal och kör inga verktyg", async () => {
    const { client, calls } = mockClient([
      reply("refusal", [toolUse("skapa_quest", { titel: "T", beskrivning: "B", kalla: "MCF", kopplad_brist: "" })]),
    ]);
    const result = await runChat(settings(client));
    expect(result.stopReason).toBe("refusal");
    expect(result.proposals).toEqual([]);
    expect(result.sources).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it("stoppar vid max_tokens, markerar avkortat och kör inga verktyg", async () => {
    const { client, calls } = mockClient([
      reply("max_tokens", [{ type: "text", text: "Del av svar" }, toolUse("sok_kunskap", { fraga: "vatten" })], "Del av svar"),
    ]);
    const result = await runChat(settings(client));
    expect(result.stopReason).toBe("max_tokens");
    expect(result.text).toContain("avkortat");
    expect(result.sources).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it("fortsätter vid pause_turn", async () => {
    const { client, calls } = mockClient([
      reply("pause_turn", [{ type: "text", text: "Del 1." }], "Del 1."),
      reply("end_turn", [{ type: "text", text: "Del 2." }], "Del 2."),
    ]);
    const result = await runChat(settings(client));
    expect(result.stopReason).toBe("end_turn");
    expect(calls).toHaveLength(2);
    expect(calls[1].messages.at(-1)?.role).toBe("assistant");
  });

  it("använder bara texten efter sista fallback-blocket och nollställer strömmen", async () => {
    const content = [
      { type: "text", text: "Jag kan inte hjälpa till." },
      { type: "fallback", from: { model: "a" }, to: { model: "b" } },
      { type: "text", text: "Så här gör du." },
    ];
    const { client } = mockClient([
      reply("end_turn", content, undefined, ["Jag kan inte ", "hjälpa till.", { type: "fallback" }, "Så här ", "gör du."]),
    ]);
    const deltas: string[] = [];
    const resets: string[] = [];
    const result = await runChat({ ...settings(client, (d) => deltas.push(d)), onReset: (k) => resets.push(k) });
    expect(result.text).toBe("Så här gör du.");
    expect(result.text).not.toContain("kan inte hjälpa");
    expect(resets).toEqual([""]);
    expect(deltas.join("")).toContain("Så här gör du.");
  });

  it("behåller text från tidigare turer vid fallback och lägger hela innehållet i historiken", async () => {
    const fb = { type: "fallback", from: { model: "a" }, to: { model: "b" } };
    const { client, calls } = mockClient([
      reply("tool_use", [{ type: "text", text: "Jag söker." }, toolUse("sok_kunskap", { fraga: "vatten" })], "Jag söker."),
      reply(
        "tool_use",
        [{ type: "text", text: "Vägrar" }, toolUse("hamta_profil", {}, "gammal"), fb, { type: "text", text: "Nytt." }, toolUse("hamta_profil", {}, "ny")],
        undefined,
        ["Vägrar", fb, "Nytt."],
      ),
      reply("end_turn", [{ type: "text", text: "Klart." }], "Klart."),
    ]);
    const resets: string[] = [];
    const result = await runChat({ ...settings(client), onReset: (k) => resets.push(k) });
    expect(result.text).toBe("Jag söker.\n\nNytt.\n\nKlart.");
    expect(resets).toEqual(["Jag söker."]);
    // Fallback-blocket och texterna ligger kvar i historiken. Verktygsanropet före blocket får inget tool_result och skickas inte med.
    const assistant = calls[2].messages[3].content as { type: string; id?: string }[];
    expect(assistant.map((b) => b.type)).toEqual(["text", "fallback", "text", "tool_use"]);
    const results = calls[2].messages[4].content as { tool_use_id: string }[];
    expect(results.map((r) => r.tool_use_id)).toEqual(["ny"]);
  });

  it("avbryter strömmen och loopen när signalen avbryts", async () => {
    const ac = new AbortController();
    const { client, calls, aborted } = mockClient([reply("tool_use", [toolUse("hamta_profil", {})]), reply("end_turn", [])]);
    ac.abort();
    const result = await runChat({ ...settings(client), signal: ac.signal });
    expect(result.stopReason).toBe("aborted");
    expect(calls).toHaveLength(0);
    expect(aborted.count).toBe(0);
  });

  it("avbryter efter maxTurns", async () => {
    const loop = Array.from({ length: 3 }, (_, i) =>
      reply("tool_use", [toolUse("hamta_profil", {}, `id${i}`)]),
    );
    const { client, calls } = mockClient(loop);
    const result = await runChat({ ...settings(client), maxTurns: 3 });
    expect(result.stopReason).toBe("tool_loop_limit");
    expect(calls).toHaveLength(3);
  });
});

describe("runStructured", () => {
  const task = STRUCTURED_TASKS.profil;
  const valid = {
    samtycke_kanslig_information: false,
    hushall: { antal_personer: 2, antal_vuxna: 2, antal_barn: 0, receptbelagd_medicin: "", medicin_notering: "" },
    medlemmar: [{ namn: "Anna", alder: "35", sarskilda_behov: "", vanliga_platser: [{ typ: "hem", beskrivning: "Lägenheten" }], kan: ["El"], har: [] }],
    husdjur: [],
    bostad: { typ: "lägenhet", vaning: "2", kallare: "nej", egen_brunn: "nej" },
    resurser: { mat: "", vatten: "", utrustning: "", kontanter: "", medicin: "" },
    befintliga_planer: "",
    saknas: [],
  };
  const run = (message: Msg) =>
    runStructured({
      client: { stream: vi.fn(), create: vi.fn(async () => message) } as unknown as ClaudeClient,
      model: "claude-opus-5-5",
      skill: "intervju-profil",
      task: "profil",
      input: { svar: "Vi är två." },
      schema: task.schema,
      ctx,
    });

  it("returnerar validerad JSON och använder json_schema med effort medium", async () => {
    const create = vi.fn(async () => reply("end_turn", [{ type: "text", text: JSON.stringify(valid) }]).message);
    const result = await runStructured({
      client: { stream: vi.fn(), create } as unknown as ClaudeClient,
      model: "claude-opus-5-5",
      skill: "intervju-profil",
      task: "profil",
      input: { svar: "Vi är två." },
      schema: task.schema,
      ctx,
    });
    expect(result).toMatchObject({ ok: true, data: valid });
    const params = create.mock.calls[0] as unknown as [Record<string, unknown>];
    const output = params[0].output_config as { effort: string; format: { type: string } };
    expect(output.effort).toBe("medium");
    expect(output.format.type).toBe("json_schema");
    expect(params[0]).not.toHaveProperty("thinking");
  });

  it("skickar vidare avbrytssignalen till create", async () => {
    const create = vi.fn(async () => reply("end_turn", [{ type: "text", text: JSON.stringify(valid) }]).message);
    const ac = new AbortController();
    await runStructured({
      client: { stream: vi.fn(), create } as unknown as ClaudeClient,
      model: "claude-opus-5-5",
      skill: "intervju-profil",
      task: "profil",
      input: {},
      schema: task.schema,
      ctx,
      signal: ac.signal,
    });
    expect((create.mock.calls[0] as unknown as unknown[])[1]).toBe(ac.signal);
  });

  it("läser bara texten efter fallback-blocket", async () => {
    const message = reply("end_turn", [
      { type: "text", text: "Vägran, inte JSON" },
      { type: "fallback", from: { model: "a" }, to: { model: "b" } },
      { type: "text", text: JSON.stringify(valid) },
    ]).message;
    expect(await run(message)).toMatchObject({ ok: true, data: valid });
  });

  it("avvisar refusal, max_tokens, ogiltig JSON och fel format", async () => {
    expect(await run(reply("refusal", []).message)).toMatchObject({ ok: false, code: "refusal" });
    expect(await run(reply("max_tokens", [{ type: "text", text: "{" }]).message)).toMatchObject({ ok: false });
    expect(await run(reply("end_turn", [{ type: "text", text: "inte json" }]).message)).toMatchObject({ ok: false });
    expect(await run(reply("end_turn", [{ type: "text", text: '{"hushall":1}' }]).message)).toMatchObject({ ok: false });
  });
});

describe("describeError och effort", () => {
  const headers = new Headers();
  it("mappar typade fel till svenska meddelanden", () => {
    const auth = new Anthropic.AuthenticationError(401, {}, "x", headers);
    const bad = new Anthropic.BadRequestError(400, {}, "x", headers);
    const rate = new Anthropic.RateLimitError(429, {}, "x", headers);
    expect(describeError(auth).code).toBe("no_key");
    expect(describeError(bad).code).toBe("bad_request");
    expect(describeError(rate)).toMatchObject({ code: "api_error" });
    expect(describeError(new Error("x")).message).toMatch(/fel/);
  });

  it("väljer effort per skill", () => {
    expect(effortForSkill(null)).toBe("low");
    expect(effortForSkill("gruppplan")).toBe("medium");
    expect(effortForSkill("krisovning")).toBe("medium");
    expect(effortForSkill("intervju-profil")).toBe("low");
  });
});

describe("bostadsanalys med bilder", () => {
  const img = { media_type: "image/jpeg" as const, data: "TWFu" };
  const answer = {
    sammanfattning: "x",
    mojliga_risker: [],
    mojliga_rum_med_battre_skydd: [],
    atgarder: [],
    vad_bilden_inte_visar: [],
    forbehall: "Vägledning, inte en garanti.",
  };

  it("buildUserContent lägger bildblocken före texten med rätt media_type", () => {
    const content = buildUserContent([img, { media_type: "image/png", data: "TWE=" }], "text");
    expect(content).toEqual([
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "TWFu" } },
      { type: "image", source: { type: "base64", media_type: "image/png", data: "TWE=" } },
      { type: "text", text: "text" },
    ]);
    expect(buildUserContent([], "bara text")).toBe("bara text");
  });

  it("splitImages tar bilder bara för uppgiften bostad och validerar dem", () => {
    expect(splitImages("bostad", { a: 1, bilder: [img] })).toEqual({ rest: { a: 1 }, images: [img] });
    expect(splitImages("bostad", { a: 1 })).toEqual({ rest: { a: 1 }, images: [] });
    expect(splitImages("analys", { bilder: [img] })).toHaveProperty("error");
    expect(splitImages("bostad", { bilder: [{ media_type: "application/pdf", data: "TWFu" }] })).toHaveProperty("error");
    expect(splitImages("bostad", { bilder: [img, img, img, img] })).toHaveProperty("error");
  });

  it("runStructured skickar bilderna före texten och lägger inte bilddata i texten", async () => {
    const { client } = mockClient([reply("end_turn", [{ type: "text", text: JSON.stringify(answer) }])]);
    const result = await runStructured({
      client,
      model: "claude-opus-5-5",
      skill: "bostadsanalys",
      task: "bostad",
      input: { bostadstyp: "villa", bilder: [img] },
      schema: STRUCTURED_TASKS.bostad.schema,
      ctx,
    });
    expect(result.ok).toBe(true);
    const params = (client.create as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const content = params.messages[0].content as { type: string; text?: string; source?: { media_type: string } }[];
    expect(content.map((b) => b.type)).toEqual(["image", "text"]);
    expect(content[0].source?.media_type).toBe("image/jpeg");
    expect(content[1].text).toContain("1 bild(er) bifogas");
    expect(content[1].text).not.toContain("TWFu");
  });

  it("runStructured avvisar ogiltiga bilder utan att anropa Claude", async () => {
    const { client } = mockClient([]);
    const result = await runStructured({
      client,
      model: "m",
      skill: "bostadsanalys",
      task: "bostad",
      input: { bilder: [{ media_type: "image/bmp", data: "TWFu" }] },
      schema: STRUCTURED_TASKS.bostad.schema,
      ctx,
    });
    expect(result).toMatchObject({ ok: false, code: "bad_request" });
    expect(client.create).not.toHaveBeenCalled();
  });
});
