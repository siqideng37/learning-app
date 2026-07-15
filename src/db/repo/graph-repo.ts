import { eq, or, sql } from "drizzle-orm";
import { nodes, edges, threads, messages } from "@/db/schema";
import { normalizeName } from "./normalize";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export type Node = typeof nodes.$inferSelect;
export type Edge = typeof edges.$inferSelect;
export type Thread = typeof threads.$inferSelect;
export type Message = typeof messages.$inferSelect;

export async function createThread(
  db: Db,
  input: { kind: string; title?: string },
): Promise<Thread> {
  const [row] = await db
    .insert(threads)
    .values({ kind: input.kind, title: input.title ?? "" })
    .returning();
  return row;
}

export async function addMessage(
  db: Db,
  input: { threadId: string; role: string; content: string },
): Promise<Message> {
  const [row] = await db.insert(messages).values(input).returning();
  return row;
}

export async function createNode(
  db: Db,
  input: {
    name: string;
    type: string;
    plane: string;
    summary?: string;
    aliases?: string[];
    origin?: string;
    sourceThreadId?: string;
  },
): Promise<Node> {
  const [row] = await db
    .insert(nodes)
    .values({
      name: input.name,
      normalizedName: normalizeName(input.name),
      type: input.type,
      plane: input.plane,
      summary: input.summary ?? "",
      aliases: input.aliases ?? [],
      origin: input.origin ?? "looked_up",
      sourceThreadId: input.sourceThreadId,
    })
    .returning();
  return row;
}

export async function findNodeByName(db: Db, name: string): Promise<Node | null> {
  const norm = normalizeName(name);
  const rows = await db
    .select()
    .from(nodes)
    .where(
      or(
        eq(nodes.normalizedName, norm),
        sql`EXISTS (
          SELECT 1 FROM jsonb_array_elements_text(${nodes.aliases}) AS alias
          WHERE lower(trim(alias)) = ${norm}
        )`,
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function createEdge(
  db: Db,
  input: {
    sourceId: string;
    targetId: string;
    relation: string;
    description?: string;
    kind?: string;
    sourceThreadId?: string;
  },
): Promise<Edge> {
  const [row] = await db
    .insert(edges)
    .values({
      sourceId: input.sourceId,
      targetId: input.targetId,
      relation: input.relation,
      description: input.description ?? "",
      kind: input.kind ?? "explicit",
      sourceThreadId: input.sourceThreadId,
    })
    .returning();
  return row;
}
