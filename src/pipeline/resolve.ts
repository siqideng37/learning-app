import type { EmbeddingClient } from "@/embeddings/types";
import type { ExtractedEntity, ExtractedRelationship } from "@/llm/types";
import { resolveNodeType, resolveRelationType } from "@/db/ontology/registry";
import {
  createNode, findNodeByNameAndType, updateNodeEmbedding, findSimilarNodes, createEdge,
  type Node,
} from "@/db/repo/graph-repo";
import { normalizeName } from "@/db/repo/normalize";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export const DUPLICATE_SIMILARITY_THRESHOLD = 0.9;

export interface ResolveResult {
  created: Node[];
  matched: Node[];
  suggestedDuplicates: { entity: string; existingNodeId: string }[];
  edgeCount: number;
}

function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

export async function resolve(
  deps: { db: Db; embeddings: EmbeddingClient },
  extracted: { entities: ExtractedEntity[]; relationships: ExtractedRelationship[] },
  sourceThreadId: string | null,
  origin: "looked_up" | "self_authored" = "looked_up",
): Promise<ResolveResult> {
  const { db, embeddings } = deps;
  const created: Node[] = [];
  const matched: Node[] = [];
  const suggestedDuplicates: ResolveResult["suggestedDuplicates"] = [];
  const byName = new Map<string, Node>(); // resolved nodes this run, keyed by lowercased name

  // Phase 1: classify each entity as a match (reuse existing) or new — no
  // embeddings needed, so no external calls here.
  const toCreate: { entity: ExtractedEntity; typeName: string }[] = [];
  for (const entity of extracted.entities) {
    const { name: typeName } = await resolveNodeType(db, {
      name: entity.type, plane: entity.plane === "language" ? "language" : "world",
    });
    const existing = await findNodeByNameAndType(db, entity.name, typeName);
    if (existing) {
      matched.push(existing);
      byName.set(normalizeName(entity.name), existing);
    } else {
      toCreate.push({ entity, typeName });
    }
  }

  // Phase 2: embed all new entities in ONE batched request (Voyage bills and
  // rate-limits per request, so batching is both cheaper and avoids 429s).
  const vectors =
    toCreate.length > 0
      ? await embeddings.embed(toCreate.map(({ entity }) => `${entity.name}. ${entity.summary}`))
      : [];

  // Phase 3: for each new entity, run the conservative duplicate check against
  // its pre-computed vector, then create + store.
  for (let i = 0; i < toCreate.length; i++) {
    const { entity, typeName } = toCreate[i];
    const vector = vectors[i];

    const near = await findSimilarNodes(db, vector, { limit: 1, excludeIds: [] });
    if (near.length > 0 && near[0].embedding && cosine(vector, near[0].embedding) >= DUPLICATE_SIMILARITY_THRESHOLD) {
      suggestedDuplicates.push({ entity: entity.name, existingNodeId: near[0].id });
    }

    const node = await createNode(db, {
      name: entity.name,
      type: typeName,
      plane: entity.plane,
      summary: entity.summary,
      aliases: entity.aliases,
      origin,
      sourceThreadId: sourceThreadId ?? undefined,
    });
    await updateNodeEmbedding(db, node.id, vector);
    created.push({ ...node, embedding: vector });
    byName.set(normalizeName(entity.name), node);
  }

  let edgeCount = 0;
  for (const rel of extracted.relationships) {
    const source = byName.get(normalizeName(rel.sourceName));
    const target = byName.get(normalizeName(rel.targetName));
    if (!source || !target) continue; // endpoint not among resolved entities — skip
    const { name: relationName } = await resolveRelationType(db, { name: rel.relation });
    await createEdge(db, {
      sourceId: source.id, targetId: target.id, relation: relationName,
      description: rel.description, kind: "explicit", sourceThreadId: sourceThreadId ?? undefined,
    });
    edgeCount++;
  }

  return { created, matched, suggestedDuplicates, edgeCount };
}
