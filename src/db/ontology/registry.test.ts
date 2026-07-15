import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { nodeTypes, relationTypes } from "@/db/schema";
import { seedOntology, resolveNodeType, resolveRelationType } from "./registry";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  return t.db;
}

describe("ontology registry", () => {
  it("seeds node and relation types idempotently", async () => {
    const db = await freshDb();
    await seedOntology(db);
    await seedOntology(db); // second call must not duplicate
    const types = await db.select().from(nodeTypes);
    const rels = await db.select().from(relationTypes);
    expect(types).toHaveLength(9);
    expect(rels).toHaveLength(5);
  });

  it("reuses an existing type on case-insensitive match", async () => {
    const db = await freshDb();
    await seedOntology(db);
    const r = await resolveNodeType(db, { name: "place", plane: "world", description: "" });
    expect(r).toEqual({ name: "Place", created: false });
  });

  it("creates and tracks a genuinely new type", async () => {
    const db = await freshDb();
    await seedOntology(db);
    const r = await resolveNodeType(db, { name: "Deity", plane: "world", description: "A god." });
    expect(r.created).toBe(true);
    expect(r.name).toBe("Deity");
    const rows = await db.select().from(nodeTypes);
    expect(rows).toHaveLength(10);
  });

  it("reuses relations case-insensitively and creates new ones", async () => {
    const db = await freshDb();
    await seedOntology(db);
    expect(await resolveRelationType(db, { name: "CONTAINS_ROOT", description: "" }))
      .toEqual({ name: "contains_root", created: false });
    const made = await resolveRelationType(db, { name: "rivals", description: "Competes with." });
    expect(made).toEqual({ name: "rivals", created: true });
  });
});
