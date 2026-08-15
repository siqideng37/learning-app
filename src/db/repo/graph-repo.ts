import { eq, or, sql, and, asc, desc, ilike, notInArray, isNotNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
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

export type EdgeWithNodes = Edge & { sourceName: string; targetName: string };

export async function findNodeByNameAndType(
  db: Db, name: string, type: string,
): Promise<Node | null> {
  const norm = normalizeName(name);
  const rows = await db
    .select()
    .from(nodes)
    .where(and(eq(nodes.type, type), eq(nodes.normalizedName, norm)))
    .limit(1);
  return rows[0] ?? null;
}

export async function updateNodeEmbedding(
  db: Db, nodeId: string, embedding: number[],
): Promise<void> {
  await db.update(nodes).set({ embedding }).where(eq(nodes.id, nodeId));
}

export async function findSimilarNodes(
  db: Db, embedding: number[], opts: { limit: number; excludeIds: string[] },
): Promise<Node[]> {
  const vec = JSON.stringify(embedding);
  const conditions = [isNotNull(nodes.embedding)];
  if (opts.excludeIds.length > 0) {
    conditions.push(notInArray(nodes.id, opts.excludeIds));
  }
  return db
    .select()
    .from(nodes)
    .where(and(...conditions))
    .orderBy(sql`${nodes.embedding} <=> ${vec}::vector`)
    .limit(opts.limit);
}

export async function listNodes(db: Db, search?: string): Promise<Node[]> {
  const base = db.select().from(nodes);
  const rows = search
    ? await base.where(ilike(nodes.name, `%${search}%`)).orderBy(asc(nodes.name))
    : await base.orderBy(asc(nodes.name));
  return rows;
}

export async function getNodeWithEdges(
  db: Db, id: string,
): Promise<{ node: Node; edges: EdgeWithNodes[] } | null> {
  const [node] = await db.select().from(nodes).where(eq(nodes.id, id)).limit(1);
  if (!node) return null;

  const src = alias(nodes, "src");
  const tgt = alias(nodes, "tgt");
  const rows = await db
    .select({
      edge: edges,
      sourceName: src.name,
      targetName: tgt.name,
    })
    .from(edges)
    .innerJoin(src, eq(edges.sourceId, src.id))
    .innerJoin(tgt, eq(edges.targetId, tgt.id))
    .where(sql`${edges.sourceId} = ${id} OR ${edges.targetId} = ${id}`)
    .orderBy(desc(edges.createdAt));

  return {
    node,
    edges: rows.map((r) => ({ ...r.edge, sourceName: r.sourceName, targetName: r.targetName })),
  };
}

export async function listThreads(
  db: Db,
): Promise<{ id: string; title: string; kind: string; createdAt: Date }[]> {
  return db
    .select({ id: threads.id, title: threads.title, kind: threads.kind, createdAt: threads.createdAt })
    .from(threads)
    .orderBy(desc(threads.createdAt));
}

export async function getThreadMessages(db: Db, threadId: string): Promise<Message[]> {
  return db
    .select()
    .from(messages)
    .where(eq(messages.threadId, threadId))
    .orderBy(asc(messages.createdAt));
}

export async function setThreadTitle(db: Db, threadId: string, title: string): Promise<void> {
  await db.update(threads).set({ title }).where(eq(threads.id, threadId));
}

export async function deleteThread(db: Db, threadId: string): Promise<void> {
  await db.delete(threads).where(eq(threads.id, threadId));
}
