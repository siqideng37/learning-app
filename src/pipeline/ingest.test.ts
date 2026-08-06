import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import { FakeLlmClient } from "@/llm/fake";
import { FakeEmbeddingClient } from "@/embeddings/fake";
import { createThread } from "@/db/repo/graph-repo";
import { threads as threadsTable } from "@/db/schema";
import { ingest } from "./ingest";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

describe("ingest", () => {
  it("runs extract→resolve→connect against an existing thread and does not create a thread", async () => {
    const t = await createTestDb();
    close = t.close;
    const db = t.db;
    await seedOntology(db);
    const thread = await createThread(db, { kind: "qa" });

    const llm = new FakeLlmClient({
      extraction: {
        entities: [{ name: "-polis", type: "Root", plane: "language", summary: "Greek: city", aliases: [] }],
        relationships: [],
      },
      judgments: [],
    });
    const result = await ingest(
      { db, llm, embeddings: new FakeEmbeddingClient() },
      { threadId: thread.id, text: "what does -polis mean", origin: "looked_up" },
    );

    expect(result.createdCount).toBe(1);
    expect(result.created[0].name).toBe("-polis");
    // no NEW thread created — still exactly the one we made
    expect(await db.select().from(threadsTable)).toHaveLength(1);
  });
});
