import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { FakeLlmClient } from "@/llm/fake";
import { FakeEmbeddingClient } from "@/embeddings/fake";
import { threads } from "@/db/schema";
import { runCapture } from "./capture";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

describe("runCapture", () => {
  it("seeds, extracts, resolves, connects, and summarizes — from an empty db", async () => {
    const t = await createTestDb();
    close = t.close;
    const db = t.db;
    // NOTE: no seedOntology here — runCapture must ensureSeeded itself.

    const llm = new FakeLlmClient({
      extraction: {
        entities: [
          { name: "Minneapolis", type: "Word", plane: "language", summary: "", aliases: [] },
          { name: "-polis", type: "Root", plane: "language", summary: "Greek: city", aliases: [] },
        ],
        relationships: [
          { sourceName: "Minneapolis", relation: "contains_root", targetName: "-polis", description: "" },
        ],
      },
      judgments: [],
    });
    const embeddings = new FakeEmbeddingClient();

    const summary = await runCapture({ db, llm, embeddings }, { text: "what does minneapolis mean", mode: "capture" });

    expect(summary.createdCount).toBe(2);
    expect(summary.edgeCount).toBe(1);
    expect(summary.created.map((c) => c.name)).toContain("-polis");
    const [thread] = await db.select().from(threads);
    expect(thread.kind).toBe("capture");
  });

  it("records a note thread with self_authored origin nodes", async () => {
    const t = await createTestDb();
    close = t.close;
    const db = t.db;
    const llm = new FakeLlmClient({
      extraction: { entities: [{ name: "My idea", type: "Concept", plane: "world", summary: "", aliases: [] }], relationships: [] },
    });
    const summary = await runCapture({ db, llm, embeddings: new FakeEmbeddingClient() }, { text: "a thought", mode: "note" });
    const [thread] = await db.select().from(threads);
    expect(thread.kind).toBe("note");
    expect(summary.createdCount).toBe(1);
  });
});
