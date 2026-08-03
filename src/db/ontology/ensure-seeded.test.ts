import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { nodeTypes } from "@/db/schema";
import { ensureSeeded } from "./ensure-seeded";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  return t.db;
}

describe("ensureSeeded", () => {
  it("seeds when the ontology is empty", async () => {
    const db = await freshDb();
    await ensureSeeded(db);
    expect(await db.select().from(nodeTypes)).toHaveLength(9);
  });

  it("is a no-op when already seeded (no duplication)", async () => {
    const db = await freshDb();
    await ensureSeeded(db);
    await ensureSeeded(db);
    expect(await db.select().from(nodeTypes)).toHaveLength(9);
  });
});
