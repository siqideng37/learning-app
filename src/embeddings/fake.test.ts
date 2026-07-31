import { describe, it, expect } from "vitest";
import { FakeEmbeddingClient } from "./fake";
import { EMBEDDING_DIMENSIONS } from "./types";

describe("FakeEmbeddingClient", () => {
  it("returns a 1024-dim vector per input", async () => {
    const c = new FakeEmbeddingClient();
    const out = await c.embed(["hello", "world"]);
    expect(out).toHaveLength(2);
    expect(out[0]).toHaveLength(EMBEDDING_DIMENSIONS);
  });

  it("is deterministic: same text → same vector", async () => {
    const c = new FakeEmbeddingClient();
    const [a] = await c.embed(["minneapolis"]);
    const [b] = await c.embed(["minneapolis"]);
    expect(a).toEqual(b);
  });

  it("differs for different text", async () => {
    const c = new FakeEmbeddingClient();
    const [a] = await c.embed(["a"]);
    const [b] = await c.embed(["b"]);
    expect(a).not.toEqual(b);
  });
});
