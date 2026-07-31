import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import { FakeEmbeddingClient } from "@/embeddings/fake";
import { createNode, findNodeByName } from "@/db/repo/graph-repo";
import { resolve } from "./resolve";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  await seedOntology(t.db);
  return t.db;
}
const embeddings = new FakeEmbeddingClient();

describe("resolve service", () => {
  it("creates a new node for an unseen entity", async () => {
    const db = await freshDb();
    const res = await resolve({ db, embeddings }, {
      entities: [{ name: "Minneapolis", type: "Place", plane: "world", summary: "", aliases: [] }],
      relationships: [],
    }, null);
    expect(res.created).toHaveLength(1);
    expect(res.matched).toHaveLength(0);
    expect((await findNodeByName(db, "minneapolis"))?.name).toBe("Minneapolis");
  });

  it("matches an existing node of the same name and type", async () => {
    const db = await freshDb();
    await createNode(db, { name: "Paris", type: "Place", plane: "world" });
    const res = await resolve({ db, embeddings }, {
      entities: [{ name: "Paris", type: "Place", plane: "world", summary: "", aliases: [] }],
      relationships: [],
    }, null);
    expect(res.matched).toHaveLength(1);
    expect(res.created).toHaveLength(0);
  });

  it("does NOT merge same name across different types", async () => {
    const db = await freshDb();
    await createNode(db, { name: "Paris", type: "Place", plane: "world" });
    const res = await resolve({ db, embeddings }, {
      entities: [{ name: "Paris", type: "Person", plane: "world", summary: "prince of Troy", aliases: [] }],
      relationships: [],
    }, null);
    expect(res.created).toHaveLength(1); // new Person:Paris, distinct from Place:Paris
  });

  it("creates explicit edges between resolved endpoints", async () => {
    const db = await freshDb();
    const res = await resolve({ db, embeddings }, {
      entities: [
        { name: "Minneapolis", type: "Word", plane: "language", summary: "", aliases: [] },
        { name: "-polis", type: "Root", plane: "language", summary: "", aliases: [] },
      ],
      relationships: [
        { sourceName: "Minneapolis", relation: "contains_root", targetName: "-polis", description: "" },
      ],
    }, null);
    expect(res.created).toHaveLength(2);
    expect(res.edgeCount).toBe(1);
  });

  it("links a relationship endpoint despite quote/whitespace differences in names", async () => {
    const db = await freshDb();
    const res = await resolve({ db, embeddings }, {
      entities: [
        { name: "Minneapolis", type: "Word", plane: "language", summary: "", aliases: [] },
        { name: "-polis", type: "Root", plane: "language", summary: "", aliases: [] },
      ],
      relationships: [
        // relationship refers to the same entities but with surrounding whitespace/quotes
        { sourceName: "  Minneapolis  ", relation: "contains_root", targetName: "\"-polis\"", description: "" },
      ],
    }, null);
    expect(res.edgeCount).toBe(1);
  });

  it("marks nodes self_authored when origin is a note", async () => {
    const db = await freshDb();
    const res = await resolve({ db, embeddings }, {
      entities: [{ name: "My idea", type: "Concept", plane: "world", summary: "", aliases: [] }],
      relationships: [],
    }, null, "self_authored");
    expect(res.created[0].origin).toBe("self_authored");
  });
});
