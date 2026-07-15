import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import {
  createThread, addMessage, createNode, findNodeByName, createEdge,
} from "./graph-repo";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  await seedOntology(t.db);
  return t.db;
}

describe("graph repository", () => {
  it("creates a thread with messages", async () => {
    const db = await freshDb();
    const thread = await createThread(db, { kind: "qa", title: "apolis" });
    const msg = await addMessage(db, { threadId: thread.id, role: "user", content: "what is -polis?" });
    expect(thread.kind).toBe("qa");
    expect(msg.threadId).toBe(thread.id);
  });

  it("creates a node and finds it by normalized name", async () => {
    const db = await freshDb();
    await createNode(db, { name: "Minneapolis", type: "Place", plane: "world" });
    const found = await findNodeByName(db, "  minneapolis ");
    expect(found?.name).toBe("Minneapolis");
  });

  it("finds a node by one of its aliases", async () => {
    const db = await freshDb();
    await createNode(db, { name: "-polis", type: "Root", plane: "language", aliases: ["polis"] });
    const found = await findNodeByName(db, "Polis");
    expect(found?.name).toBe("-polis");
  });

  it("returns null when no node matches", async () => {
    const db = await freshDb();
    expect(await findNodeByName(db, "nothing")).toBeNull();
  });

  it("creates an edge between two nodes", async () => {
    const db = await freshDb();
    const a = await createNode(db, { name: "Minneapolis", type: "Word", plane: "language" });
    const b = await createNode(db, { name: "-polis", type: "Root", plane: "language" });
    const edge = await createEdge(db, {
      sourceId: a.id, targetId: b.id, relation: "contains_root", kind: "explicit",
    });
    expect(edge.sourceId).toBe(a.id);
    expect(edge.targetId).toBe(b.id);
    expect(edge.relation).toBe("contains_root");
  });
});
