import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import {
  createThread, addMessage, createNode, findNodeByName, createEdge,
  findNodeByNameAndType, updateNodeEmbedding, findSimilarNodes, listNodes, getNodeWithEdges,
  listThreads, getThreadMessages, setThreadTitle, deleteThread,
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

describe("pipeline repository additions", () => {
  it("findNodeByNameAndType matches only within the same type", async () => {
    const db = await freshDb();
    await createNode(db, { name: "Paris", type: "Place", plane: "world" });
    expect((await findNodeByNameAndType(db, "paris", "Place"))?.name).toBe("Paris");
    expect(await findNodeByNameAndType(db, "paris", "Person")).toBeNull();
  });

  it("updateNodeEmbedding then findSimilarNodes ranks by cosine distance", async () => {
    const db = await freshDb();
    const a = await createNode(db, { name: "A", type: "Concept", plane: "world" });
    const b = await createNode(db, { name: "B", type: "Concept", plane: "world" });
    const v = (x: number, y: number) => [x, y, ...Array(1022).fill(0)];
    await updateNodeEmbedding(db, a.id, v(1, 0));
    await updateNodeEmbedding(db, b.id, v(0, 1));
    const near = await findSimilarNodes(db, v(0.9, 0.1), { limit: 1, excludeIds: [] });
    expect(near[0].name).toBe("A");
  });

  it("findSimilarNodes excludes given ids and unembedded nodes", async () => {
    const db = await freshDb();
    const a = await createNode(db, { name: "A", type: "Concept", plane: "world" });
    const v = (x: number) => [x, ...Array(1023).fill(0)];
    await updateNodeEmbedding(db, a.id, v(1));
    expect(await findSimilarNodes(db, v(1), { limit: 5, excludeIds: [a.id] })).toHaveLength(0);
  });

  it("listNodes filters by case-insensitive search", async () => {
    const db = await freshDb();
    await createNode(db, { name: "Minneapolis", type: "Place", plane: "world" });
    await createNode(db, { name: "Paris", type: "Place", plane: "world" });
    expect(await listNodes(db, "minne")).toHaveLength(1);
    expect(await listNodes(db)).toHaveLength(2);
  });

  it("getNodeWithEdges returns the node and its edges with endpoint names", async () => {
    const db = await freshDb();
    const a = await createNode(db, { name: "Minneapolis", type: "Word", plane: "language" });
    const b = await createNode(db, { name: "-polis", type: "Root", plane: "language" });
    await createEdge(db, { sourceId: a.id, targetId: b.id, relation: "contains_root" });
    const detail = await getNodeWithEdges(db, a.id);
    expect(detail?.node.name).toBe("Minneapolis");
    expect(detail?.edges[0].targetName).toBe("-polis");
  });
});

describe("thread repository helpers", () => {
  it("lists threads newest-first and reads their messages oldest-first", async () => {
    const db = await freshDb();
    const t1 = await createThread(db, { kind: "qa", title: "first" });
    await addMessage(db, { threadId: t1.id, role: "user", content: "q1" });
    await addMessage(db, { threadId: t1.id, role: "assistant", content: "a1" });
    const t2 = await createThread(db, { kind: "qa", title: "second" });

    const threads = await listThreads(db);
    expect(threads[0].id).toBe(t2.id); // newest first
    expect(threads.map((t) => t.title)).toContain("first");

    const msgs = await getThreadMessages(db, t1.id);
    expect(msgs.map((m) => m.content)).toEqual(["q1", "a1"]);
  });

  it("sets a thread title", async () => {
    const db = await freshDb();
    const t = await createThread(db, { kind: "qa" });
    await setThreadTitle(db, t.id, "Meaning of -polis");
    const threads = await listThreads(db);
    expect(threads.find((x) => x.id === t.id)?.title).toBe("Meaning of -polis");
  });

  it("deleteThread removes the thread and cascades to its messages", async () => {
    const db = await freshDb();
    const t = await createThread(db, { kind: "qa", title: "doomed" });
    await addMessage(db, { threadId: t.id, role: "user", content: "q1" });

    await deleteThread(db, t.id);

    const threads = await listThreads(db);
    expect(threads.find((x) => x.id === t.id)).toBeUndefined();
    const msgs = await getThreadMessages(db, t.id);
    expect(msgs).toEqual([]);
  });
});
