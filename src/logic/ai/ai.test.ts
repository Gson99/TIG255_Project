import { afterEach, describe, expect, it, vi } from "vitest";
import { parseSseBuffer } from "./sse";
import { backendSourceToSource, parseLabels } from "./labels";
import { AI_SLOW_TEXT, chatSafely, NO_AI_TEXT, noAiAdapter } from "./chat";
import { applySseEvent, createServerAdapter, finishServerAnswer } from "./serverAdapter";
import { resolveMode, availableModes, modeLabel, type Availability } from "./modes";
import { AiError, type AiAdapter, type AiRequest } from "./types";
import { defaultState } from "../../state/defaultState";

describe("parseSseBuffer", () => {
  it("parsar flera händelser och sparar ofullständig rest", () => {
    const buf = 'event: text\ndata: {"delta":"Hej"}\n\nevent: text\ndata: {"delta":" du"}\n\nevent: do';
    const { events, rest } = parseSseBuffer(buf);
    expect(events).toEqual([
      { event: "text", data: '{"delta":"Hej"}' },
      { event: "text", data: '{"delta":" du"}' },
    ]);
    expect(rest).toBe("event: do");
  });

  it("hanterar CRLF, kommentarer och flera data-rader", () => {
    const { events, rest } = parseSseBuffer(": ping\r\n\r\nevent: done\r\ndata: a\r\ndata: b\r\n\r\n");
    expect(events).toEqual([{ event: "done", data: "a\nb" }]);
    expect(rest).toBe("");
  });

  it("ger event 'message' när event-rad saknas", () => {
    expect(parseSseBuffer("data: x\n\n").events).toEqual([{ event: "message", data: "x" }]);
  });

  it("kan matas i bitar", () => {
    const first = parseSseBuffer('event: text\ndata: {"del');
    expect(first.events).toEqual([]);
    const second = parseSseBuffer(first.rest + 'ta":"a"}\n\n');
    expect(second.events).toEqual([{ event: "text", data: '{"delta":"a"}' }]);
  });
});

describe("parseLabels", () => {
  it("delar upp text och etiketter", () => {
    expect(parseLabels("Ha vatten [MCF]. Prata ihop er [AI-förslag]")).toEqual([
      { type: "text", text: "Ha vatten " },
      { type: "label", label: "MCF" },
      { type: "text", text: ". Prata ihop er " },
      { type: "label", label: "AI-förslag" },
    ]);
  });

  it("känner igen alla fyra etiketter och lämnar okända hakparenteser", () => {
    const segs = parseLabels("[Ready Together][Din grupp] [Okänd]");
    expect(segs.filter((s) => s.type === "label").map((s) => (s as { label: string }).label)).toEqual([
      "Ready Together",
      "Din grupp",
    ]);
    expect(segs[segs.length - 1]).toEqual({ type: "text", text: " [Okänd]" });
  });

  it("text utan etiketter blir ett segment", () => {
    expect(parseLabels("bara text")).toEqual([{ type: "text", text: "bara text" }]);
    expect(parseLabels("")).toEqual([]);
  });
});

describe("källetiketter", () => {
  it("formaterar MCF och Ready Together", () => {
    const base = { path: null, readDate: "2026-12-10", kind: "källtext" as const };
    expect(backendSourceToSource({ ...base, source: "MCF", section: "Vatten" }).label).toBe("MCF · Vatten");
    expect(
      backendSourceToSource({ ...base, source: "Ready Together", section: "Grannar", kind: "sammanfattning" }).label,
    ).toBe("Ready Together (sammanfattning, brittisk källa) · Grannar");
  });

  it("använder bara http-sökvägar som länk", () => {
    const s = { source: "MCF" as const, section: "A", readDate: "", kind: "källtext" as const };
    expect(backendSourceToSource({ ...s, path: "https://mcf.se/x" }).url).toBe("https://mcf.se/x");
    expect(backendSourceToSource({ ...s, path: "/x" }).url).toBeUndefined();
  });
});

describe("serverhändelser", () => {
  it("provider-händelsen sparar notisen när den lokala modellen tar över", () => {
    let acc: Parameters<typeof applySseEvent>[0] = { text: "", done: null };
    acc = applySseEvent(acc, { event: "provider", data: '{"name":"Llama (lokal)","model":"llama3.2:3b","note":"Gemini gick inte att nå, så den lokala modellen svarar."}' });
    expect(acc.note).toContain("lokala modellen");
    acc = applySseEvent(acc, { event: "text", data: '{"delta":"Hej"}' });
    expect(acc.text).toBe("Hej");
    expect(applySseEvent(acc, { event: "provider", data: '{"note":null}' }).note).toBe(acc.note);
  });

  it("bygger svar av text- och done-händelser och tar med välformade proposals", () => {
    let acc: Parameters<typeof applySseEvent>[0] = { text: "", done: null };
    acc = applySseEvent(acc, { event: "text", data: '{"delta":"Hej "}' });
    acc = applySseEvent(acc, { event: "text", data: '{"delta":"där"}' });
    expect(acc.text).toBe("Hej där");
    acc = applySseEvent(acc, {
      event: "done",
      data: JSON.stringify({
        text: "Hej där [MCF]",
        sources: [{ source: "MCF", section: "Vatten", path: null, readDate: "x", kind: "källtext" }],
        stopReason: "end_turn",
        proposals: [
          { id: "forslag-1", tool: "skapa_quest", input: { titel: "Köp vatten", beskrivning: "x", kalla: "MCF", kopplad_brist: "water" } },
          { type: "skapa_quest", data: {} },
          { id: "forslag-2", tool: "okant_verktyg", input: {} },
        ],
      }),
    });
    const answer = finishServerAnswer(acc);
    expect(answer.text).toBe("Hej där [MCF]");
    expect(answer.sources).toEqual([{ label: "MCF · Vatten", url: undefined }]);
    expect(answer.origin).toBe("ai");
    expect(answer.proposals).toEqual([
      { id: "forslag-1", tool: "skapa_quest", input: { titel: "Köp vatten", beskrivning: "x", kalla: "MCF", kopplad_brist: "water" } },
    ]);
  });

  it("error-händelse ger AiError med kod", () => {
    expect(() =>
      applySseEvent({ text: "", done: null }, { event: "error", data: '{"message":"Ingen nyckel","code":"no_key"}' }),
    ).toThrowError(expect.objectContaining({ code: "no_key", message: "Ingen nyckel" }));
  });

  it("refusal i stopReason ger AiError refusal", () => {
    expect(() =>
      finishServerAnswer({ text: "", done: { text: "Det kan jag inte hjälpa till med.", stopReason: "refusal" } }),
    ).toThrowError(expect.objectContaining({ code: "refusal" }));
  });
});

describe("serveradapter med mockad fetch", () => {
  afterEach(() => vi.unstubAllGlobals());

  function sseResponse(chunks: string[]): Response {
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const ch of chunks) c.enqueue(enc.encode(ch));
        c.close();
      },
    });
    return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
  }

  const req: AiRequest = { question: "Hej", history: [], state: defaultState };

  it("läser en ström uppdelad mitt i en händelse", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        sseResponse([
          'event: text\ndata: {"delta":"Hej"}\n\nevent: te',
          'xt\ndata: {"delta":"!"}\n\n',
          'event: done\ndata: {"text":"Hej!","sources":[],"skill":null,"stopReason":"end_turn","proposals":[]}\n\n',
        ]),
      ),
    );
    const seen: string[] = [];
    const answer = await createServerAdapter("m").chat(req, (t) => seen.push(t));
    expect(seen).toEqual(["Hej", "Hej!"]);
    expect(answer.text).toBe("Hej!");
    expect(answer.sources).toEqual([]);
  });

  it.each([
    [400, "bad_request", "Meddelandena saknas."],
    [413, "bad_request", "Anropet är för stort (max 10 MB)."],
  ])("icke-SSE JSON-fel (HTTP %i) blir AiError med serverns kod och text", async (status, code, message) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: false, code, message }), { status, headers: { "Content-Type": "application/json" } })),
    );
    await expect(createServerAdapter("m").chat(req, () => {})).rejects.toMatchObject({ code, message });
  });

  it("JSON-svar med status 200 behandlas också som fel, inte som ström", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: false, code: "no_key", message: "Ingen nyckel" }), { status: 200, headers: { "Content-Type": "application/json" } })),
    );
    await expect(createServerAdapter("m").chat(req, () => {})).rejects.toMatchObject({ code: "no_key", message: "Ingen nyckel" });
  });

  it("skickar skill och bara det som behövs i kontexten", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      sseResponse(['event: done\ndata: {"text":"Hej","sources":[],"stopReason":"end_turn","proposals":[]}\n\n']),
    );
    vi.stubGlobal("fetch", fetchMock);
    await createServerAdapter("m").chat({ ...req, skill: "intervju-profil" }, () => {});
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.skill).toBe("intervju-profil");
    expect(body.context.plan).toBeNull();
    expect(body.context.map).toBeNull();
    expect(body.context.profile.samtycke_kanslig_information).toBe(false);
  });

  it("nätverksfel ger AiError network", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fail"))));
    await expect(createServerAdapter("m").chat(req, () => {})).rejects.toMatchObject({ code: "network" });
  });
});

describe("chatSafely", () => {
  const req: AiRequest = { question: "Vad betyder Hesa Fredrik-signalerna?", history: [], state: defaultState };

  function failing(mode: AiAdapter["mode"], error: Error): AiAdapter {
    return {
      mode,
      label: mode,
      chat: async () => {
        throw error;
      },
      structured: async () => null,
    };
  }

  it("fel ger ett tydligt felmeddelande, aldrig ett påhittat svar", async () => {
    const answer = await chatSafely(failing("server", new AiError("network", "Servern svarar inte")), req, () => {});
    expect(answer.origin).toBe("error");
    expect(answer.text).toBe(AI_SLOW_TEXT);
    expect(answer.sources).toEqual([]);
  });

  it("no_key visar serverns förklaring, serverns svenska fel behålls, tekniska fel döljs", async () => {
    const a = await chatSafely(failing("server", new AiError("no_key", "GEMINI_API_KEY saknas på servern")), req, () => {});
    expect(a).toMatchObject({ origin: "error", text: "GEMINI_API_KEY saknas på servern" });
    const b = await chatSafely(failing("ollama", new Error("signal is aborted without reason")), req, () => {});
    expect(b.text).toBe(AI_SLOW_TEXT);
    const c = await chatSafely(failing("server", new AiError("api_error", "Gratiskvoten är slut")), req, () => {});
    expect(c.text).toBe("AI:n kunde inte svara just nu: Gratiskvoten är slut");
  });

  it("utan AI säger guiden att ingen AI är ansluten", async () => {
    const a = await chatSafely(noAiAdapter, req, () => {});
    expect(a).toMatchObject({ origin: "error", text: NO_AI_TEXT });
  });

  it("refusal visar backendens meddelande utan påhittat svar", async () => {
    const answer = await chatSafely(failing("server", new AiError("refusal", "Det kan jag inte svara på.")), req, () => {});
    expect(answer.text).toBe("Det kan jag inte svara på.");
    expect(answer.refusal).toBe(true);
    expect(answer.sources).toEqual([]);
    expect(answer.origin).toBe("ai");
  });

  it("lyckat anrop returneras oförändrat", async () => {
    const ok: AiAdapter = {
      mode: "server",
      label: "c",
      chat: async () => ({ text: "Svar", sources: [], proposals: [], origin: "ai" }),
      structured: async () => null,
    };
    expect((await chatSafely(ok, req, () => {})).text).toBe("Svar");
  });
});

describe("lägesval", () => {
  const none: Availability = { ollama: false, server: false };

  it("utan tillgänglig AI blir läget none (ingen simulering)", () => {
    expect(resolveMode("server", none)).toBe("none");
    expect(resolveMode("ollama", none)).toBe("none");
    expect(resolveMode(null, none)).toBe("none");
  });

  it("tillgängligt valt läge behålls, annars väljs första tillgängliga", () => {
    expect(resolveMode("server", { ...none, server: true })).toBe("server");
    expect(resolveMode("server", { ...none, ollama: true })).toBe("ollama");
    expect(resolveMode(null, { ...none, server: true, ollama: true })).toBe("server");
  });

  it("listar bara tillgängliga lägen", () => {
    expect(availableModes(none)).toEqual([]);
    expect(availableModes({ ...none, ollama: true })).toEqual(["ollama"]);
    expect(availableModes({ server: true, ollama: true })).toEqual(["server", "ollama"]);
  });

  it("lägesbadgens texter", () => {
    const d = { ollamaModel: "llama3.2:3b", serverModel: "gemini-3.5-flash-lite" };
    expect(modeLabel("none", d)).toBe("Ingen AI ansluten");
    expect(modeLabel("ollama", d)).toBe("Ollama: llama3.2:3b (lokal)");
    expect(modeLabel("server", d)).toBe("Gemini: gemini-3.5-flash-lite (via server)");
    expect(modeLabel("server", { ...d, serverName: "Llama (lokal)", serverModel: "llama3.2:3b" })).toBe("Llama (lokal): llama3.2:3b (via server)");
  });
});
