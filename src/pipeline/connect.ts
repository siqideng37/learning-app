import type { LlmClient } from "@/llm/types";
import {
  findSimilarNodes, createEdge, getNodeWithEdges, type Node,
} from "@/db/repo/graph-repo";
import { resolveRelationType } from "@/db/ontology/registry";
import { createConnectionSuggestion } from "@/db/repo/suggestions-repo";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export const CONNECT_CANDIDATE_LIMIT = 5;

export async function connect(
  deps: { db: Db; llm: LlmClient },
  newNodes: Node[],
  sourceThreadId: string | null,
): Promise<{ inferredEdgeCount: number; suggestions: { newNodeName: string; relatedNodeName: string; reason: string }[] }> {
  const { db, llm } = deps;
  let inferredEdgeCount = 0;
  const suggestions: { newNodeName: string; relatedNodeName: string; reason: string }[] = [];
  const newIds = newNodes.map((n) => n.id);

  for (const inputNode of newNodes) {
    // newNodes may carry a stale in-memory copy captured before the node's
    // embedding was persisted (createNode + updateNodeEmbedding are separate
    // calls upstream). Re-fetch to see the current embedding.
    const current = await getNodeWithEdges(db, inputNode.id);
    const node = current?.node;
    if (!node?.embedding) continue;
    const candidates = await findSimilarNodes(db, node.embedding, {
      limit: CONNECT_CANDIDATE_LIMIT, excludeIds: newIds,
    });
    if (candidates.length === 0) continue;

    const judgments = await llm.judgeConnections(node, candidates);
    const byId = new Map(candidates.map((c) => [c.id, c]));

    for (const j of judgments) {
      if (!j.related) continue;
      const related = byId.get(j.candidateId);
      if (!related) continue;

      const { name: relationName } = await resolveRelationType(db, { name: j.relation });
      await createEdge(db, {
        sourceId: node.id, targetId: related.id, relation: relationName,
        description: j.reason, kind: "inferred", sourceThreadId: sourceThreadId ?? undefined,
      });
      inferredEdgeCount++;

      await createConnectionSuggestion(db, {
        newNodeId: node.id, relatedNodeId: related.id, reason: j.reason,
      });
      suggestions.push({ newNodeName: node.name, relatedNodeName: related.name, reason: j.reason });
    }
  }

  return { inferredEdgeCount, suggestions };
}
