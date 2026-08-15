import { eq, desc } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { connectionSuggestions, nodes } from "@/db/schema";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;
export type ConnectionSuggestion = typeof connectionSuggestions.$inferSelect;
export type SuggestionStatus = "pending" | "explored" | "dismissed";

export async function createConnectionSuggestion(
  db: Db,
  input: { newNodeId: string; relatedNodeId: string; reason: string },
): Promise<ConnectionSuggestion> {
  const [row] = await db.insert(connectionSuggestions).values(input).returning();
  return row;
}

export interface PendingSuggestion {
  id: string;
  newNodeName: string;
  relatedNodeName: string;
  reason: string;
  createdAt: Date;
}

export async function listPendingSuggestions(db: Db): Promise<PendingSuggestion[]> {
  const newNode = alias(nodes, "new_node");
  const relatedNode = alias(nodes, "related_node");
  const rows = await db
    .select({
      id: connectionSuggestions.id,
      newNodeName: newNode.name,
      relatedNodeName: relatedNode.name,
      reason: connectionSuggestions.reason,
      createdAt: connectionSuggestions.createdAt,
    })
    .from(connectionSuggestions)
    .innerJoin(newNode, eq(connectionSuggestions.newNodeId, newNode.id))
    .innerJoin(relatedNode, eq(connectionSuggestions.relatedNodeId, relatedNode.id))
    .where(eq(connectionSuggestions.status, "pending"))
    .orderBy(desc(connectionSuggestions.createdAt));
  return rows;
}

export async function updateSuggestionStatus(
  db: Db, id: string, status: SuggestionStatus,
): Promise<void> {
  await db.update(connectionSuggestions).set({ status }).where(eq(connectionSuggestions.id, id));
}
