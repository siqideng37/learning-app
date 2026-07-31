import { describe, it, expect, vi } from "vitest";
import { VoyageEmbeddingClient } from "./voyage";

describe("VoyageEmbeddingClient", () => {
  it("POSTs texts and parses the returned vectors", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({ data: [{ embedding: [0.1, 0.2] }, { embedding: [0.3, 0.4] }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    const c = new VoyageEmbeddingClient({ apiKey: "pa-x", model: "voyage-3.5", fetchImpl });
    const out = await c.embed(["a", "b"]);

    expect(out).toEqual([[0.1, 0.2], [0.3, 0.4]]);
    const call = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const url = call[0];
    const init = call[1];
    expect(url).toBe("https://api.voyageai.com/v1/embeddings");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer pa-x");
    expect(JSON.parse(init.body as string)).toEqual({ input: ["a", "b"], model: "voyage-3.5" });
  });

  it("throws on a non-200 response", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 500 }));
    const c = new VoyageEmbeddingClient({ apiKey: "pa-x", model: "voyage-3.5", fetchImpl });
    await expect(c.embed(["a"])).rejects.toThrow(/Voyage/);
  });
});
