import { nodeTypes, relationTypes } from "@/db/schema";
import type { Vocabulary } from "@/llm/types";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export async function loadVocabulary(db: Db): Promise<Vocabulary> {
  const types = await db.select({ name: nodeTypes.name }).from(nodeTypes);
  const rels = await db.select({ name: relationTypes.name }).from(relationTypes);
  return { nodeTypes: types.map((t) => t.name), relations: rels.map((r) => r.name) };
}
