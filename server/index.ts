import fs from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import {
  createClaudeClient,
  describeError,
  effortForSkill,
  runChat,
  runStructured,
  REFUSAL_MESSAGE,
  type ClaudeClient,
} from "./claude";
import { getHost, getModel, getPort, hasApiKey, ROOT_DIR } from "./config";
import { buildSystem } from "./prompt";
import { getKnowledge } from "./rag";
import { chooseSkill, isSkillName, type SkillName } from "./skills";
import { STRUCTURED_TASKS } from "./schemas";
import { parseBbox } from "../src/logic/shelterGeo";
import { createShelterService } from "./shelters";
import type { ToolContext } from "./tools";

const envFile = path.join(ROOT_DIR, ".env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const NO_KEY_REASON = "ANTHROPIC_API_KEY saknas på servern";
const MAX_MESSAGES = 40;

let client: ClaudeClient | null = null;
function getClient(): ClaudeClient {
  client ??= createClaudeClient();
  return client;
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

app.get("/api/status", (_req, res) => {
  const ok = hasApiKey();
  res.json({ claude: ok, model: getModel(), reason: ok ? null : NO_KEY_REASON });
});

const shelterService = createShelterService();

// Skyddsrum från MCF för ett begränsat område: /api/shelters?bbox=väst,syd,öst,norr
app.get("/api/shelters", async (req: Request, res: Response) => {
  const check = parseBbox(req.query.bbox);
  if (!check.ok) return res.status(400).json({ ok: false, code: "bad_request", message: check.message });
  return res.json(await shelterService.get(check.bbox));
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
  res.on("close", () => {
    closed = true;
    abort.abort(); // webbläsaren kopplade ifrån: avbryt Claude-anropet och verktygsloopen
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
  if (!hasApiKey()) return fail("no_key", NO_KEY_REASON);

  const lastUser = messages[messages.length - 1].content;
  const skill: SkillName | null = isSkillName(body.skill) ? body.skill : chooseSkill(lastUser);
  const ctx = readContext(body.context);

  try {
    const knowledge = getKnowledge();
    const result = await runChat({
      client: getClient(),
      model: getModel(),
      system: buildSystem({ skill, profile: ctx.profile, chunks: knowledge.chunks }),
      messages,
      ctx,
      search: knowledge.search,
      effort: effortForSkill(skill),
      onText: (delta) => send("text", { delta }),
      onReset: (keep) => send("reset", { text: keep }),
      signal: abort.signal,
    });
    if (closed) return;
    if (result.stopReason === "refusal") return fail("refusal", REFUSAL_MESSAGE);
    send("done", {
      text: result.text,
      sources: result.sources,
      skill,
      stopReason: result.stopReason,
      proposals: result.proposals,
    });
    res.end();
  } catch (err) {
    if (closed) return res.end();
    const failure = describeError(err);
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
  if (!hasApiKey()) return res.status(503).json({ ok: false, code: "no_key", message: NO_KEY_REASON });

  const abort = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) abort.abort(); // webbläsaren kopplade ifrån: avbryt Claude-anropet
  });

  try {
    const result = await runStructured({
      client: getClient(),
      model: getModel(),
      skill: isSkillName(body.skill) ? body.skill : null,
      task: body.task,
      input: body.input ?? null,
      schema: STRUCTURED_TASKS[body.task].schema,
      ctx: readContext(body.context),
      signal: abort.signal,
    });
    if (result.ok) return res.json(result);
    return res.status(result.code === "refusal" ? 422 : result.code === "bad_request" ? 400 : 502).json(result);
  } catch (err) {
    if (abort.signal.aborted) return res.end();
    const failure = describeError(err);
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
  console.log(`Nära-servern lyssnar på http://${host}:${port} (Claude: ${hasApiKey() ? "på" : "av, nyckel saknas"})`);
});
