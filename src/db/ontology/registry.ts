import { sql } from "drizzle-orm";
import { nodeTypes, relationTypes } from "@/db/schema";
import { SEED_NODE_TYPES, SEED_RELATION_TYPES } from "./seed";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export async function seedOntology(db: Db): Promise<void> {
  await db.insert(nodeTypes).values([...SEED_NODE_TYPES]).onConflictDoNothing();
  await db.insert(relationTypes).values([...SEED_RELATION_TYPES]).onConflictDoNothing();
}

export async function resolveNodeType(
  db: Db,
  input: { name: string; plane: "world" | "language"; description?: string },
): Promise<{ name: string; created: boolean }> {
  const existing = await db
    .select({ name: nodeTypes.name })
    .from(nodeTypes)
    .where(sql`lower(${nodeTypes.name}) = lower(${input.name})`)
    .limit(1);
  if (existing.length > 0) return { name: existing[0].name, created: false };

  await db.insert(nodeTypes).values({
    name: input.name,
    plane: input.plane,
    description: input.description ?? "",
  });
  return { name: input.name, created: true };
}

export async function resolveRelationType(
  db: Db,
  input: { name: string; description?: string },
): Promise<{ name: string; created: boolean }> {
  const existing = await db
    .select({ name: relationTypes.name })
    .from(relationTypes)
    .where(sql`lower(${relationTypes.name}) = lower(${input.name})`)
    .limit(1);
  if (existing.length > 0) return { name: existing[0].name, created: false };

  await db.insert(relationTypes).values({
    name: input.name,
    description: input.description ?? "",
  });
  return { name: input.name, created: true };
}
