import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import { FakeLlmClient } from "@/llm/fake";
import { FakeEmbeddingClient } from "@/embeddings/fake";
import { createNode, updateNodeEmbedding, getNodeWithEdges } from "@/db/repo/graph-repo";
import { connectionSuggestions } from "@/db/schema";
import { connect } from "./connect";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  await seedOntology(t.db);
  return t.db;
}
const embeddings = new FakeEmbeddingClient();

async function embeddedNode(db: never, name: string, type: string) {
  const node = await createNode(db, { name, type, plane: "language" });
  const [v] = await embeddings.embed([name]);
  await updateNodeEmbedding(db, node.id, v);
  return { ...node, embedding: v };
}

describe("connect service", () => {
  it("creates an inferred edge and suggestion for a judged-related candidate", async () => {
    const db = await freshDb();
    const existing = await embeddedNode(db as never, "Minneapolis", "Word");
    const fresh = await embeddedNode(db as never, "Annapolis", "Word");
    const llm = new FakeLlmClient({
      judgments: [{ candidateId: existing.id, related: true, relation: "shares_root_with", reason: "both end in -polis" }],
    });

    const res = await connect({ db, llm }, [fresh], null);
    expect(res.inferredEdgeCount).toBe(1);
    expect(res.suggestions).toHaveLength(1);
    expect(await db.select().from(connectionSuggestions)).toHaveLength(1);

    const detail = await getNodeWithEdges(db, fresh.id);
    expect(detail?.edges.some((e) => e.kind === "inferred")).toBe(true);
  });

  it("does nothing when the llm judges no meaningful connection", async () => {
    const db = await freshDb();
    await embeddedNode(db as never, "Paris", "Place");
    const fresh = await embeddedNode(db as never, "London", "Place");
    const llm = new FakeLlmClient({ judgments: [] });

    const res = await connect({ db, llm }, [fresh], null);
    expect(res.inferredEdgeCount).toBe(0);
    expect(res.suggestions).toHaveLength(0);
  });
});
