export type SourceName = "MCF" | "Ready Together";
export type SourceKind = "källtext" | "sammanfattning";

/** Det som visas för användaren som källhänvisning. */
export interface Source {
  source: SourceName;
  section: string;
  path: string | null;
  readDate: string;
  kind: SourceKind;
}

export interface Chunk extends Source {
  id: string;
  text: string;
}

export interface Hit {
  chunk: Chunk;
  score: number;
}

/** Gränssnitt som kan bytas mot embeddings-sökning senare. */
export interface KnowledgeSearch {
  search(query: string, k: number): Hit[];
}

export function toSource(chunk: Chunk): Source {
  const { source, section, path, readDate, kind } = chunk;
  return { source, section, path, readDate, kind };
}
