import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import { createNode } from "./graph-repo";
import {
  createConnectionSuggestion, listPendingSuggestions, updateSuggestionStatus,
} from "./suggestions-repo";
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

  it("listPendingSuggestions returns only pending ones with joined node names, newest first", async () => {
    const db = await freshDb();
    const a = await createNode(db, { name: "Annapolis", type: "Word", plane: "language" });
    const b = await createNode(db, { name: "-polis", type: "Root", plane: "language" });
    const c = await createNode(db, { name: "Minneapolis", type: "Word", plane: "language" });
    const older = await createConnectionSuggestion(db, {
      newNodeId: a.id, relatedNodeId: b.id, reason: "shared Greek root",
    });
    const newer = await createConnectionSuggestion(db, {
      newNodeId: c.id, relatedNodeId: b.id, reason: "also shares -polis",
    });
    await updateSuggestionStatus(db, older.id, "dismissed");

    const pending = await listPendingSuggestions(db);

    expect(pending).toHaveLength(1);
    expect(pending[0].id).toBe(newer.id);
    expect(pending[0].newNodeName).toBe("Minneapolis");
    expect(pending[0].relatedNodeName).toBe("-polis");
    expect(pending[0].reason).toBe("also shares -polis");
  });

  it("updateSuggestionStatus changes the status", async () => {
    const db = await freshDb();
    const a = await createNode(db, { name: "Annapolis", type: "Word", plane: "language" });
    const b = await createNode(db, { name: "-polis", type: "Root", plane: "language" });
    const s = await createConnectionSuggestion(db, {
      newNodeId: a.id, relatedNodeId: b.id, reason: "shared Greek root",
    });

    await updateSuggestionStatus(db, s.id, "explored");

    const [row] = await db.select().from(connectionSuggestions);
    expect(row.status).toBe("explored");
  });
});
