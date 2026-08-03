import { describe, it, expect, afterEach } from "vitest";
import { sql } from "drizzle-orm";
import { createTestDb } from "./test-db";
import { seedOntology } from "@/db/ontology/registry";
import { nodes } from "@/db/schema";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

describe("pgvector kNN under PGlite", () => {
  it("orders nodes by cosine distance to a query vector", async () => {
    const t = await createTestDb();
    close = t.close;
    const db = t.db;
    await seedOntology(db);

    const v = (a: number, b: number) => [a, b, ...Array(1022).fill(0)];
    await db.insert(nodes).values([
      { name: "A", normalizedName: "a", type: "Concept", plane: "world", embedding: v(1, 0) },
      { name: "B", normalizedName: "b", type: "Concept", plane: "world", embedding: v(0, 1) },
    ]);

    const query = v(0.9, 0.1);
    const rows = await db
      .select({ name: nodes.name })
      .from(nodes)
      .orderBy(sql`${nodes.embedding} <=> ${JSON.stringify(query)}::vector`)
      .limit(2);

    expect(rows.map((r) => r.name)).toEqual(["A", "B"]);
  });
});
