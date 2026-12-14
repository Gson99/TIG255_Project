import fs from "node:fs";
import path from "node:path";
import { KNOWLEDGE_DIR } from "../config";
import { svenskifiera } from "./svenskifiera";
import type { Chunk, SourceKind, SourceName } from "./types";

interface FileSpec {
  file: string;
  source: SourceName;
  readDate: string;
  kind: SourceKind;
}

export const KNOWLEDGE_FILES: FileSpec[] = [
  { file: "mcf-rad-hemberedskap.md", source: "MCF", readDate: "2026-12-10", kind: "källtext" },
  { file: "ready-together-rad.md", source: "Ready Together", readDate: "2026-12-14", kind: "sammanfattning" },
];

/** Returnerar raderna under "## Från källan", fram till nästa "## "-rubrik. Allt annat ignoreras. */
function extractFromSource(markdown: string): string[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => /^##\s+Från källan\s*$/.test(l));
  if (start === -1) return [];
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break;
    body.push(line);
  }
  return body;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
}

/** "Sida: /vatten/..." eller "Sidor: /a/ och /b/" -> "/vatten/..." resp. "/a/, /b/". */
function extractPath(lines: string[]): { path: string | null; rest: string[] } {
  const idx = lines.findIndex((l) => /^Sid(?:a|or):/.test(l));
  if (idx === -1) return { path: null, rest: lines };
  const paths = lines[idx].match(/\/[^\s,]*/g);
  const rest = lines.filter((_, i) => i !== idx);
  return { path: paths ? paths.join(", ") : null, rest };
}

export function chunkMarkdown(markdown: string, spec: Omit<FileSpec, "file">): Chunk[] {
  const body = extractFromSource(markdown);
  const chunks: Chunk[] = [];
  let heading: string | null = null;
  let current: string[] = [];

  const flush = () => {
    if (heading === null) return;
    const { path: sidPath, rest } = extractPath(current);
    const text = rest
      .filter((l) => l.trim() !== "---")
      .join("\n")
      .trim();
    if (text) {
      const rensad = spec.source === "Ready Together";
      const section = heading.replace(/^\d+\.\s*/, "").trim();
      chunks.push({
        id: `${slugify(spec.source)}-${slugify(section)}`,
        source: spec.source,
        section: rensad ? svenskifiera(section) : section,
        path: sidPath,
        readDate: spec.readDate,
        kind: spec.kind,
        text: rensad ? svenskifiera(text) : text,
      });
    }
  };

  for (const line of body) {
    const m = /^###\s+(.+?)\s*$/.exec(line);
    if (m) {
      flush();
      heading = m[1];
      current = [];
    } else if (heading !== null) {
      current.push(line);
    }
  }
  flush();
  return chunks;
}

export function loadChunks(dir: string = KNOWLEDGE_DIR): Chunk[] {
  return KNOWLEDGE_FILES.flatMap(({ file, ...spec }) =>
    chunkMarkdown(fs.readFileSync(path.join(dir, file), "utf8"), spec),
  );
}
