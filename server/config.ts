import path from "node:path";
import { fileURLToPath } from "node:url";

const serverDir = path.dirname(fileURLToPath(import.meta.url));

export const ROOT_DIR = path.resolve(serverDir, "..");
export const KNOWLEDGE_DIR = path.join(ROOT_DIR, "kunskapsbas");
export const AI_DIR = path.join(ROOT_DIR, "ai");

export const DEFAULT_MODEL = "claude-opus-5-5";
export const DEFAULT_PORT = 8787;
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export function getModel(): string {
  return process.env.CLAUDE_MODEL || DEFAULT_MODEL;
}

export function getPort(): number {
  const port = Number(process.env.PORT);
  return Number.isInteger(port) && port > 0 ? port : DEFAULT_PORT;
}

/** Servern binder som standard bara till loopback så att andra på nätverket inte kan använda API-nyckeln. */
export function getHost(): string {
  return process.env.HOST || "127.0.0.1";
}

/** Nyckeln läses bara här i server/. Värdet loggas aldrig. */
export function hasApiKey(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}
