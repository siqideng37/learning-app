import { connectionSuggestions } from "@/db/schema";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;
export type ConnectionSuggestion = typeof connectionSuggestions.$inferSelect;

export async function createConnectionSuggestion(
  db: Db,
  input: { newNodeId: string; relatedNodeId: string; reason: string },
): Promise<ConnectionSuggestion> {
  const [row] = await db.insert(connectionSuggestions).values(input).returning();
  return row;
}
