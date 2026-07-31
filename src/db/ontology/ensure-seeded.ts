import { nodeTypes } from "@/db/schema";
import { seedOntology } from "./registry";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export async function ensureSeeded(db: Db): Promise<void> {
  const existing = await db.select({ name: nodeTypes.name }).from(nodeTypes).limit(1);
  if (existing.length === 0) {
    await seedOntology(db);
  }
}
