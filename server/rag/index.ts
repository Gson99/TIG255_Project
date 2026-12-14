import { loadChunks } from "./chunks";
import { Bm25Search } from "./search";
import type { Chunk, KnowledgeSearch } from "./types";

let cached: { chunks: Chunk[]; search: KnowledgeSearch } | null = null;

/** Bygger indexet en gång per process. Byt ut Bm25Search här för att använda embeddings. */
export function getKnowledge(): { chunks: Chunk[]; search: KnowledgeSearch } {
  if (!cached) {
    const chunks = loadChunks();
    cached = { chunks, search: new Bm25Search(chunks) };
  }
  return cached;
}

export * from "./types";
