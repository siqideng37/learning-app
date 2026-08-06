import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import { FakeEmbeddingClient } from "@/embeddings/fake";
import { createNode, updateNodeEmbedding } from "@/db/repo/graph-repo";
import { retrieveContext } from "./retrieve-context";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });
const embeddings = new FakeEmbeddingClient();

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  await seedOntology(t.db);
  return t.db;
}

describe("retrieveContext", () => {
  it("returns nearest nodes for a question", async () => {
    const db = await freshDb();
    const polis = await createNode(db, { name: "-polis", type: "Root", plane: "language", summary: "Greek: city" });
    const [v] = await embeddings.embed(["-polis"]);
    await updateNodeEmbedding(db, polis.id, v);

    const ctx = await retrieveContext({ db, embeddings }, "-polis", 5);
    expect(ctx.nodes.some((n) => n.name === "-polis")).toBe(true);
    expect(ctx.nodes[0]).toHaveProperty("summary");
  });

  it("returns empty context on an empty graph", async () => {
    const db = await freshDb();
    const ctx = await retrieveContext({ db, embeddings }, "anything");
    expect(ctx.nodes).toEqual([]);
  });
});
