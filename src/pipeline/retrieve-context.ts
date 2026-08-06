import type { EmbeddingClient } from "@/embeddings/types";
import type { AnswerContext } from "@/llm/types";
import { findSimilarNodes } from "@/db/repo/graph-repo";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export async function retrieveContext(
  deps: { db: Db; embeddings: EmbeddingClient },
  question: string,
  limit = 5,
): Promise<AnswerContext> {
  const [vector] = await deps.embeddings.embed([question]);
  const nodes = await findSimilarNodes(deps.db, vector, { limit, excludeIds: [] });
  return {
    nodes: nodes.map((n) => ({ name: n.name, type: n.type, summary: n.summary })),
  };
}
