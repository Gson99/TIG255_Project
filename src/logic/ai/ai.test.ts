import { afterEach, describe, expect, it, vi } from "vitest";
import { parseSseBuffer } from "./sse";
import { backendSourceToSource, parseLabels } from "./labels";
import { chatWithFallback } from "./fallback";
import { applySseEvent, createClaudeAdapter, finishClaudeAnswer } from "./claudeAdapter";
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

describe("claude-händelser", () => {
  it("reset nollställer texten men behåller det servern säger ska gälla", () => {
    let acc: Parameters<typeof applySseEvent>[0] = { text: "", done: null };
    acc = applySseEvent(acc, { event: "text", data: '{"delta":"Tidigare. Vägrad text"}' });
    acc = applySseEvent(acc, { event: "reset", data: '{"text":"Tidigare."}' });
    expect(acc.text).toBe("Tidigare.");
    acc = applySseEvent(acc, { event: "text", data: '{"delta":" Nytt"}' });
    expect(acc.text).toBe("Tidigare. Nytt");
    expect(applySseEvent(acc, { event: "reset", data: "{}" }).text).toBe("");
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
    const answer = finishClaudeAnswer(acc);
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
      finishClaudeAnswer({ text: "", done: { text: "Det kan jag inte hjälpa till med.", stopReason: "refusal" } }),
    ).toThrowError(expect.objectContaining({ code: "refusal" }));
  });
});

describe("claude-adapter med mockad fetch", () => {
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
    const answer = await createClaudeAdapter("m").chat(req, (t) => seen.push(t));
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
    await expect(createClaudeAdapter("m").chat(req, () => {})).rejects.toMatchObject({ code, message });
  });

  it("JSON-svar med status 200 behandlas också som fel, inte som ström", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: false, code: "no_key", message: "Ingen nyckel" }), { status: 200, headers: { "Content-Type": "application/json" } })),
    );
    await expect(createClaudeAdapter("m").chat(req, () => {})).rejects.toMatchObject({ code: "no_key", message: "Ingen nyckel" });
  });

  it("skickar skill och bara det som behövs i kontexten", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      sseResponse(['event: done\ndata: {"text":"Hej","sources":[],"stopReason":"end_turn","proposals":[]}\n\n']),
    );
    vi.stubGlobal("fetch", fetchMock);
    await createClaudeAdapter("m").chat({ ...req, skill: "intervju-profil" }, () => {});
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.skill).toBe("intervju-profil");
    expect(body.context.plan).toBeNull();
    expect(body.context.map).toBeNull();
    expect(body.context.profile.samtycke_kanslig_information).toBe(false);
  });

  it("nätverksfel ger AiError network", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fail"))));
    await expect(createClaudeAdapter("m").chat(req, () => {})).rejects.toMatchObject({ code: "network" });
  });
});

describe("chatWithFallback", () => {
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

  it("faller tillbaka till simulerat svar med svensk notis", async () => {
    const answer = await chatWithFallback(failing("claude", new AiError("network", "x")), req, () => {});
    expect(answer.origin).toBe("simulated");
    expect(answer.note).toBe("Claude kunde inte nås – visar simulerat svar.");
    expect(answer.text.length).toBeGreaterThan(0);
  });

  it("no_key och vanliga fel ger också fallback", async () => {
    const a = await chatWithFallback(failing("claude", new AiError("no_key", "x")), req, () => {});
    expect(a.origin).toBe("simulated");
    const b = await chatWithFallback(failing("ollama", new Error("boom")), req, () => {});
    expect(b.note).toBe("Ollama kunde inte nås – visar simulerat svar.");
  });

  it("refusal visar backendens meddelande utan påhittat svar", async () => {
    const answer = await chatWithFallback(failing("claude", new AiError("refusal", "Det kan jag inte svara på.")), req, () => {});
    expect(answer.text).toBe("Det kan jag inte svara på.");
    expect(answer.refusal).toBe(true);
    expect(answer.sources).toEqual([]);
    expect(answer.origin).toBe("ai");
  });

  it("lyckat anrop returneras oförändrat", async () => {
    const ok: AiAdapter = {
      mode: "claude",
      label: "c",
      chat: async () => ({ text: "Svar", sources: [], proposals: [], origin: "ai" }),
      structured: async () => null,
    };
    expect((await chatWithFallback(ok, req, () => {})).text).toBe("Svar");
  });
});

describe("lägesval", () => {
  const none: Availability = { simulated: true, ollama: false, claude: false, artifact: false };

  it("otillgängligt läge ger simulerat", () => {
    expect(resolveMode("claude", none)).toBe("simulated");
    expect(resolveMode("ollama", none)).toBe("simulated");
    expect(resolveMode("artifact", none)).toBe("simulated");
    expect(resolveMode(null, none)).toBe("simulated");
  });

  it("tillgängligt valt läge behålls", () => {
    expect(resolveMode("claude", { ...none, claude: true })).toBe("claude");
  });

  it("listar bara tillgängliga lägen", () => {
    expect(availableModes(none)).toEqual(["simulated"]);
    expect(availableModes({ ...none, ollama: true, artifact: true })).toEqual(["simulated", "ollama", "artifact"]);
  });

  it("lägesbadgens texter", () => {
    const d = { ollamaModel: "llama3.2:3b", claudeModel: "claude-opus-5-5" };
    expect(modeLabel("simulated", d)).toBe("Simulerad AI");
    expect(modeLabel("ollama", d)).toBe("Ollama: llama3.2:3b (lokal)");
    expect(modeLabel("claude", d)).toBe("Claude: claude-opus-5-5 (via server)");
    expect(modeLabel("artifact", d)).toBe("Claude i artifact (otestat)");
  });
});
