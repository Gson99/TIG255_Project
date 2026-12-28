import fs from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import { REFUSAL_MESSAGE, type ChatResult, type StructuredResult } from "./common";
import { getHost, getModel, getPort, hasApiKey, KEY_VARIABLE, localFallbackEnabled, PROVIDER_NAME, ROOT_DIR } from "./config";
import { createGeminiClient, describeGeminiError, isGeminiUnreachable, runGeminiChat, runGeminiStructured, type GeminiClient } from "./gemini";
import { checkLocalModel, LOCAL_NAME, OllamaError, runOllamaChat, runOllamaStructured } from "./ollama";
import { buildSystem } from "./prompt";
import { getKnowledge } from "./rag";
import { chooseSkill, isSkillName, type SkillName } from "./skills";
import { STRUCTURED_TASKS } from "./schemas";
import { parseBbox, SHELTER_ERROR_TEXT } from "../src/logic/shelterGeo";
import { createShelterService } from "./shelters";
import { createGeocodeService } from "./geocode";
import type { ToolContext } from "./tools";

const envFile = path.join(ROOT_DIR, ".env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const NO_KEY_REASON = `${KEY_VARIABLE} saknas på servern`;
const MAX_MESSAGES = 40;

let geminiClient: GeminiClient | null = null;
function getGeminiClient(): GeminiClient {
  geminiClient ??= createGeminiClient();
  return geminiClient;
}

const describeFailure = (err: unknown) => {
  // Bara feltyp och HTTP-status loggas, aldrig nyckel, frågor eller svar.
  const status = typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : "-";
  console.warn(`[ai] Fel från AI-tjänsten: ${err instanceof Error ? err.name : typeof err}, status ${status}`);
  if (err instanceof OllamaError) return { code: "api_error" as const, message: `${err.message} Försök igen om en stund.` };
  return describeGeminiError(err);
};

/**
 * Vilken AI som svarar: Gemini i första hand. Den lokala modellen (Llama via Ollama) används om nyckeln
 * saknas eller om Gemini inte går att nå eller inte fungerar (till exempel utan internet eller när kvoten är slut).
 */
async function localModelIfEnabled(): Promise<string | null> {
  return localFallbackEnabled() ? checkLocalModel() : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readContext(value: unknown): ToolContext {
  const c = isRecord(value) ? value : {};
  return { profile: c.profile ?? null, plan: c.plan ?? null, map: c.map ?? null, quests: c.quests ?? null };
}

type ChatMessage = { role: "user" | "assistant"; content: string };

function readMessages(value: unknown): ChatMessage[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const out: ChatMessage[] = [];
  for (const m of value) {
    if (!isRecord(m) || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return null;
    out.push({ role: m.role, content: m.content });
  }
  const recent = out.slice(-MAX_MESSAGES);
  while (recent.length > 0 && recent[0].role !== "user") recent.shift();
  return recent.length > 0 && recent[recent.length - 1].role === "user" ? recent : null;
}

const app = express();
app.use(express.json({ limit: "10mb" }));

app.get("/api/status", async (_req, res) => {
  const cloud = hasApiKey();
  const local = await localModelIfEnabled();
  res.json({
    available: cloud || local !== null,
    provider: cloud ? "gemini" : local ? "local" : "gemini",
    name: cloud ? PROVIDER_NAME : local ? LOCAL_NAME : PROVIDER_NAME,
    model: cloud ? getModel() : local,
    local: local ? { name: LOCAL_NAME, model: local } : null,
    reason: cloud ? null : local ? `${NO_KEY_REASON}. Den lokala modellen svarar.` : `${NO_KEY_REASON} och ingen lokal modell (Ollama) är igång`,
  });
});

const shelterService = createShelterService();

// Skyddsrum från MCF för ett begränsat område: /api/shelters?bbox=väst,syd,öst,norr
app.get("/api/shelters", async (req: Request, res: Response) => {
  const check = parseBbox(req.query.bbox);
  if (!check.ok) return res.status(400).json({ ok: false, code: "bad_request", message: check.message });
  try {
    return res.json(await shelterService.get(check.bbox));
  } catch {
    return res.status(502).json({ ok: false, code: "mcf_unavailable", message: SHELTER_ERROR_TEXT });
  }
});

const geocodeService = createGeocodeService();

// Platsnamn till punkt på kartan (OpenStreetMap): /api/geocode?q=Angered. Bara platstexten skickas vidare.
app.get("/api/geocode", async (req: Request, res: Response) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!q || q.length > 200) return res.status(400).json({ ok: false, code: "bad_request", message: "Ange en plats, högst 200 tecken." });
  try {
    return res.json({ ok: true, hits: await geocodeService.search(q) });
  } catch {
    return res.status(502).json({ ok: false, code: "geocode_unavailable", message: "Kartsökningen svarar inte just nu. Välj platsen på kartan i stället." });
  }
});

app.post("/api/chat", async (req: Request, res: Response) => {
  res.status(200).set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
  res.flushHeaders();
  let closed = false;
  const abort = new AbortController();
  // Livstecken var 15:e sekund. Den lokala modellen skickar hela svaret på en gång och kan behöva minuter,
  // och utan livstecken tror webbläsaren att anslutningen har dött.
  const heartbeat = setInterval(() => {
    if (!closed) res.write(": ping\n\n");
  }, 15_000);
  res.on("close", () => {
    closed = true;
    clearInterval(heartbeat);
    abort.abort(); // webbläsaren kopplade ifrån: avbryt AI-anropet och verktygsloopen
  });
  const send = (event: string, data: unknown) => {
    if (!closed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const fail = (code: string, message: string) => {
    send("error", { message, code });
    res.end();
  };

  const body: Record<string, unknown> = isRecord(req.body) ? req.body : {};
  const messages = readMessages(body.messages);
  if (!messages) return fail("bad_request", "Meddelandena saknas eller har fel format. Sista meddelandet måste vara från användaren.");
  if (body.skill !== null && body.skill !== undefined && !isSkillName(body.skill)) {
    return fail("bad_request", "Okänd skill.");
  }
  const cloud = hasApiKey();
  const lastUser = messages[messages.length - 1].content;
  const skill: SkillName | null = isSkillName(body.skill) ? body.skill : chooseSkill(lastUser);
  const ctx = readContext(body.context);
  const knowledge = getKnowledge();
  let streamed = false;
  const onText = (delta: string) => {
    streamed = true;
    send("text", { delta });
  };

  const runLocal = async (model: string, why: string | null): Promise<ChatResult> => {
    send("provider", { name: LOCAL_NAME, model, note: why });
    return runOllamaChat({ model, skill, messages, ctx, search: knowledge.search, onText, signal: abort.signal });
  };

  try {
    let result: ChatResult;
    let answeredBy = PROVIDER_NAME;
    if (!cloud) {
      const local = await localModelIfEnabled();
      if (!local) return fail("no_key", `${NO_KEY_REASON} och ingen lokal modell (Ollama) är igång`);
      result = await runLocal(local, null);
      answeredBy = LOCAL_NAME;
    } else {
      const common = {
        model: getModel(),
        system: buildSystem({ skill, profile: ctx.profile, chunks: knowledge.chunks }),
        messages,
        ctx,
        search: knowledge.search,
        onText,
        signal: abort.signal,
      };
      try {
        result = await runGeminiChat({ ...common, client: getGeminiClient() });
      } catch (err) {
        // Utan internet (eller när molnet är nere) svarar den lokala modellen, om inget hunnit visas än.
        const local = !streamed && !abort.signal.aborted && isGeminiUnreachable(err) ? await localModelIfEnabled() : null;
        if (!local) throw err;
        result = await runLocal(local, `${PROVIDER_NAME} gick inte att nå, så den lokala modellen svarar.`);
        answeredBy = LOCAL_NAME;
      }
    }
    if (closed) return;
    if (result.stopReason === "refusal") return fail("refusal", REFUSAL_MESSAGE);
    send("done", {
      text: result.text,
      sources: result.sources,
      skill,
      stopReason: result.stopReason,
      proposals: result.proposals,
      provider: answeredBy,
    });
    res.end();
  } catch (err) {
    if (closed) return res.end();
    const failure = describeFailure(err);
    fail(failure.code, failure.message);
  }
});

app.post("/api/structured", async (req: Request, res: Response) => {
  const body: Record<string, unknown> = isRecord(req.body) ? req.body : {};
  const bad = (message: string) => res.status(400).json({ ok: false, code: "bad_request", message });
  if (typeof body.task !== "string" || !(body.task in STRUCTURED_TASKS)) {
    return bad(`Okänd uppgift. Giltiga: ${Object.keys(STRUCTURED_TASKS).join(", ")}.`);
  }
  if (body.skill !== null && body.skill !== undefined && !isSkillName(body.skill)) return bad("Okänd skill.");
  const cloud = hasApiKey();
  const abort = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) abort.abort(); // webbläsaren kopplade ifrån: avbryt AI-anropet
  });

  try {
    const settings = {
      model: getModel(),
      skill: isSkillName(body.skill) ? body.skill : null,
      task: body.task,
      input: body.input ?? null,
      schema: STRUCTURED_TASKS[body.task].schema,
      ctx: readContext(body.context),
      signal: abort.signal,
    };
    let result: StructuredResult;
    let answeredBy = PROVIDER_NAME;
    const runLocal = (model: string) => {
      answeredBy = LOCAL_NAME;
      return runOllamaStructured({ ...settings, model });
    };
    if (!cloud) {
      const local = await localModelIfEnabled();
      if (!local) return res.status(503).json({ ok: false, code: "no_key", message: `${NO_KEY_REASON} och ingen lokal modell (Ollama) är igång` });
      result = await runLocal(local);
    } else {
      try {
        result = await runGeminiStructured({ ...settings, client: getGeminiClient() });
      } catch (err) {
        const local = !abort.signal.aborted && isGeminiUnreachable(err) ? await localModelIfEnabled() : null;
        if (!local) throw err;
        result = await runLocal(local);
      }
    }
    if (result.ok) return res.json({ ...result, provider: answeredBy });
    return res.status(result.code === "refusal" ? 422 : result.code === "bad_request" ? 400 : 502).json(result);
  } catch (err) {
    if (abort.signal.aborted) return res.end();
    const failure = describeFailure(err);
    const status = failure.code === "no_key" ? 503 : failure.code === "bad_request" ? 400 : 502;
    return res.status(status).json({ ok: false, ...failure });
  }
});

// Fel från body-parsern (för stor body, ogiltig JSON) blir JSON, aldrig stacktrace.
// Övriga oväntade fel blir 500 med svensk text.
app.use((err: { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
  const isParserError = typeof err.type === "string" && err.type.startsWith("entity.");
  if (!isParserError) {
    return res.status(500).json({ ok: false, code: "api_error", message: "Något gick fel på servern. Försök igen." });
  }
  const status = err.status === 413 ? 413 : 400;
  const message = status === 413 ? "Anropet är för stort (max 10 MB)." : "Ogiltigt anrop.";
  return res.status(status).json({ ok: false, code: "bad_request", message });
});

const port = getPort();
const host = getHost();
app.listen(port, host, () => {
  const ai = PROVIDER_NAME;
  const state = hasApiKey() ? `på, modell ${getModel()}` : `av, ${KEY_VARIABLE} saknas`;
  const local = localFallbackEnabled() ? "lokal reserv: Llama via Ollama om den är igång" : "ingen lokal reserv";
  console.log(`Nära-servern lyssnar på http://${host}:${port} (${ai}: ${state}; ${local})`);
});
