import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import { createNode } from "./graph-repo";
import { createConnectionSuggestion } from "./suggestions-repo";
import { connectionSuggestions } from "@/db/schema";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  await seedOntology(t.db);
  return t.db;
}

describe("suggestions repository", () => {
  it("creates a pending connection suggestion", async () => {
    const db = await freshDb();
    const a = await createNode(db, { name: "Annapolis", type: "Word", plane: "language" });
    const b = await createNode(db, { name: "-polis", type: "Root", plane: "language" });
    const s = await createConnectionSuggestion(db, {
      newNodeId: a.id, relatedNodeId: b.id, reason: "shared Greek root",
    });
    expect(s.status).toBe("pending");
    expect(await db.select().from(connectionSuggestions)).toHaveLength(1);
  });
});
