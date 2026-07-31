import { EMBEDDING_DIMENSIONS, type EmbeddingClient } from "./types";

// Deterministic hash-seeded pseudo-embedding. Not semantic — just stable and
// distinct per string, which is all the pipeline tests need.
function seededVector(text: string): number[] {
  let seed = 2166136261;
  for (let i = 0; i < text.length; i++) {
    seed ^= text.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const out: number[] = [];
  let x = seed >>> 0;
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    out.push((x / 0xffffffff) * 2 - 1);
  }
  return out;
}

export class FakeEmbeddingClient implements EmbeddingClient {
  async embed(texts: string[]): Promise<number[][]> {
    return texts.map(seededVector);
  }
}
