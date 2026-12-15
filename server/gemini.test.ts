import { ApiError, FinishReason, type GenerateContentParameters, type GenerateContentResponse, type Part } from "@google/genai";
import { afterEach, describe, expect, it } from "vitest";
import { getFallbackModels, getModel, hasApiKey, KEY_VARIABLE, PROVIDER_NAME } from "./config";
import {
  buildGeminiParts,
  describeGeminiError,
  FUNCTION_DECLARATIONS,
  partsText,
  runGeminiChat,
  runGeminiStructured,
  systemText,
  withFallbackModels,
  type GeminiClient,
} from "./gemini";
import { buildSystem } from "./prompt";
import { getKnowledge } from "./rag";
import type { JsonSchema } from "./validate";
import type { ToolContext } from "./tools";

/** Ett svar (eller en del av en ström). Cast eftersom testet bara fyller i fälten koden läser. */
function chunk(parts: Part[], finishReason?: string, blockReason?: string): GenerateContentResponse {
  return {
    candidates: [{ content: { role: "model", parts }, ...(finishReason ? { finishReason } : {}) }],
    ...(blockReason ? { promptFeedback: { blockReason } } : {}),
  } as unknown as GenerateContentResponse;
}

/** Mockad klient: varje anrop tar nästa förberedda ström eller svar. Inga nätverksanrop. */
function mockClient(streams: GenerateContentResponse[][], single?: GenerateContentResponse) {
  const calls: GenerateContentParameters[] = [];
  let i = 0;
  const client: GeminiClient = {
    async stream(params) {
      calls.push(params);
      const chunks = streams[i++];
      if (!chunks) throw new Error("För många anrop i mocken");
      return (async function* () {
        yield* chunks;
      })();
    },
    async generate(params) {
      calls.push(params);
      if (!single) throw new Error("Inget svar förberett");
      return single;
    },
  };
  return { client, calls };
}

const ctx: ToolContext = { profile: { hushall: 2 }, plan: null, map: null, quests: null };

function chat(client: GeminiClient, onText?: (d: string) => void) {
  const knowledge = getKnowledge();
  return runGeminiChat({
    client,
    model: "gemini-test",
    system: buildSystem({ skill: null, profile: ctx.profile, chunks: knowledge.chunks }),
    messages: [
      { role: "user", content: "Hej" },
      { role: "assistant", content: "Hej!" },
      { role: "user", content: "Hur mycket vatten behöver vi?" },
    ],
    ctx,
    search: knowledge.search,
    onText,
  });
}

describe("config för Gemini", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it("namn och nyckelvariabel", () => {
    expect(PROVIDER_NAME).toBe("Gemini");
    expect(KEY_VARIABLE).toBe("GEMINI_API_KEY");
  });

  it("modell och nyckel läses från miljön", () => {
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    expect(getModel()).toBe("gemini-3.5-flash-lite");
    expect(hasApiKey()).toBe(false);
    process.env.GEMINI_API_KEY = "x";
    process.env.GEMINI_MODEL = "gemini-3.8-flash";
    expect(hasApiKey()).toBe(true);
    expect(getModel()).toBe("gemini-3.8-flash");
  });
});

describe("översättning till Gemini", () => {
  it("verktyg utan parametrar får inget schema, övriga får JSON-schemat", () => {
    const profil = FUNCTION_DECLARATIONS.find((f) => f.name === "hamta_profil");
    const sok = FUNCTION_DECLARATIONS.find((f) => f.name === "sok_kunskap");
    expect(profil?.parametersJsonSchema).toBeUndefined();
    expect(sok?.parametersJsonSchema).toMatchObject({ type: "object", additionalProperties: false });
  });

  it("systemblocken slås ihop i samma ordning", () => {
    expect(systemText([{ type: "text", text: "A" }, { type: "text", text: "B" }])).toBe("A\n\nB");
  });

  it("tankedelar visas aldrig", () => {
    expect(partsText([{ text: "hemligt", thought: true }, { text: "Svar" }])).toBe("Svar");
  });

  it("bilder läggs före texten", () => {
    const parts = buildGeminiParts([{ media_type: "image/png", data: "AAA" } as never], "Text");
    expect(parts[0]).toEqual({ inlineData: { mimeType: "image/png", data: "AAA" } });
    expect(parts[1]).toEqual({ text: "Text" });
  });
});

describe("runGeminiChat", () => {
  it("strömmar text och skickar historiken med rollen model", async () => {
    const { client, calls } = mockClient([[chunk([{ text: "3–5 liter " }]), chunk([{ text: "per vuxen." }], FinishReason.STOP)]]);
    const deltas: string[] = [];
    const result = await chat(client, (d) => deltas.push(d));
    expect(result.text).toBe("3–5 liter per vuxen.");
    expect(result.stopReason).toBe("end_turn");
    expect(deltas.join("")).toBe(result.text);
    expect(calls[0].contents).toMatchObject([{ role: "user" }, { role: "model" }, { role: "user" }]);
  });

  it("kör verktyg och skickar tillbaka modellens tur oförändrad (med tankesignatur)", async () => {
    const call: Part = { functionCall: { id: "c1", name: "sok_kunskap", args: { fraga: "vatten" } }, thoughtSignature: "sig" };
    const { client, calls } = mockClient([
      [chunk([call], FinishReason.STOP)],
      [chunk([{ text: "Enligt MCF behövs vatten." }], FinishReason.STOP)],
    ]);
    const result = await chat(client);
    expect(calls).toHaveLength(2);
    const contents = calls[1].contents as { role: string; parts: Part[] }[];
    expect(contents.at(-2)).toEqual({ role: "model", parts: [call] });
    const response = contents.at(-1)!.parts[0].functionResponse!;
    expect(response).toMatchObject({ id: "c1", name: "sok_kunskap" });
    expect(response.response).toHaveProperty("output");
    expect(result.sources.length).toBeGreaterThan(0);
    expect(result.text).toBe("Enligt MCF behövs vatten.");
  });

  it("säkerhetsstopp blir refusal och inga verktyg körs", async () => {
    const call: Part = { functionCall: { name: "sok_kunskap", args: { fraga: "x" } } };
    const { client, calls } = mockClient([[chunk([call], FinishReason.SAFETY)]]);
    const result = await chat(client);
    expect(result.stopReason).toBe("refusal");
    expect(calls).toHaveLength(1);
  });

  it("blockerad fråga (promptFeedback) blir refusal", async () => {
    const { client } = mockClient([[chunk([], undefined, "SAFETY")]]);
    expect((await chat(client)).stopReason).toBe("refusal");
  });

  it("MAX_TOKENS ger en notis om avkortat svar", async () => {
    const { client } = mockClient([[chunk([{ text: "Början" }], FinishReason.MAX_TOKENS)]]);
    const result = await chat(client);
    expect(result.stopReason).toBe("max_tokens");
    expect(result.text).toContain("avkortat");
  });

  it("verktygsloopen stannar efter fyra turer", async () => {
    const call = (): GenerateContentResponse[] => [chunk([{ functionCall: { name: "hamta_profil", args: {} } }], FinishReason.STOP)];
    const { client, calls } = mockClient([call(), call(), call(), call(), call()]);
    const result = await chat(client);
    expect(calls).toHaveLength(4);
    expect(result.stopReason).toBe("tool_loop_limit");
  });
});

describe("runGeminiStructured", () => {
  const schema: JsonSchema = {
    type: "object",
    properties: { antal: { type: "integer" } },
    required: ["antal"],
    additionalProperties: false,
  } as JsonSchema;

  function structured(response: GenerateContentResponse) {
    const { client, calls } = mockClient([], response);
    const run = runGeminiStructured({ client, model: "gemini-test", skill: null, task: "profil", input: { a: 1 }, schema, ctx });
    return { run, calls };
  }

  it("ber om JSON enligt schemat och validerar svaret", async () => {
    const { run, calls } = structured(chunk([{ text: '{"antal": 3}' }], FinishReason.STOP));
    const result = await run;
    expect(result).toMatchObject({ ok: true, data: { antal: 3 } });
    expect(calls[0].config).toMatchObject({ responseMimeType: "application/json", responseJsonSchema: schema });
  });

  it("fel format ger api_error", async () => {
    const { run } = structured(chunk([{ text: '{"antal": "tre"}' }], FinishReason.STOP));
    expect(await run).toMatchObject({ ok: false, code: "api_error" });
  });

  it("säkerhetsstopp ger refusal", async () => {
    const { run } = structured(chunk([], FinishReason.PROHIBITED_CONTENT));
    expect(await run).toMatchObject({ ok: false, code: "refusal" });
  });
});

describe("describeGeminiError", () => {
  it("översätter HTTP-status till appens felkoder", () => {
    expect(describeGeminiError(new ApiError({ message: "", status: 403 })).code).toBe("no_key");
    expect(describeGeminiError(new ApiError({ message: "", status: 400 })).code).toBe("bad_request");
    const quota = describeGeminiError(new ApiError({ message: "", status: 429 }));
    expect(quota.code).toBe("api_error");
    expect(quota.message).toContain("Gratiskvoten");
    expect(describeGeminiError(new Error("nät")).code).toBe("api_error");
  });
});

describe("reservmodeller när Gemini är överbelastad", () => {
  const ok = { text: "ok" } as unknown as GenerateContentResponse;

  /** Låtsasklient som svarar med fel per modell enligt `errors`, annars ok. */
  function fake(errors: Record<string, number>) {
    const tried: string[] = [];
    const reply = async (p: GenerateContentParameters) => {
      tried.push(p.model);
      const status = errors[p.model];
      if (status) throw new ApiError({ message: "", status });
      return ok;
    };
    const client: GeminiClient = { generate: reply, stream: async (p) => (await reply(p), (async function* () {})()) };
    return { client, tried };
  }

  it("byter modell vid 503 och vid slut kvot (429)", async () => {
    const { client, tried } = fake({ huvud: 503, reserv1: 429 });
    const c = withFallbackModels(client, ["reserv1", "reserv2"]);
    expect(await c.generate({ model: "huvud", contents: "x" })).toBe(ok);
    expect(tried).toEqual(["huvud", "reserv1", "reserv2"]);
  });

  it("andra fel kastas direkt utan att byta modell", async () => {
    const { client, tried } = fake({ huvud: 400 });
    await expect(withFallbackModels(client, ["reserv1"]).generate({ model: "huvud", contents: "x" })).rejects.toMatchObject({ status: 400 });
    expect(tried).toEqual(["huvud"]);
  });

  it("ger upp med sista felet när alla modeller är överbelastade, och gäller även strömmen", async () => {
    const { client, tried } = fake({ huvud: 503, reserv1: 503 });
    const c = withFallbackModels(client, ["reserv1", "huvud"]);
    await expect(c.stream({ model: "huvud", contents: "x" })).rejects.toMatchObject({ status: 503 });
    expect(tried).toEqual(["huvud", "reserv1"]);
    expect(describeGeminiError(new ApiError({ message: "", status: 503 })).message).toMatch(/överbelastade/);
  });

  it("reservmodellerna läses från GEMINI_FALLBACK_MODELS", () => {
    const saved = process.env.GEMINI_FALLBACK_MODELS;
    process.env.GEMINI_FALLBACK_MODELS = " a , b ,";
    expect(getFallbackModels()).toEqual(["a", "b"]);
    process.env.GEMINI_FALLBACK_MODELS = "";
    expect(getFallbackModels()).toEqual([]);
    if (saved === undefined) delete process.env.GEMINI_FALLBACK_MODELS;
    else process.env.GEMINI_FALLBACK_MODELS = saved;
    expect(getFallbackModels().length).toBeGreaterThan(0);
  });
});
