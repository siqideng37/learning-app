import type { LlmClient } from "@/llm/types";
import type { EmbeddingClient } from "@/embeddings/types";
import { extract } from "./extract";
import { resolve } from "./resolve";
import { connect } from "./connect";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export interface IngestResult {
  createdCount: number;
  matchedCount: number;
  edgeCount: number;
  connectionCount: number;
  created: { name: string; type: string; plane: string }[];
  connections: { newNodeName: string; relatedNodeName: string; reason: string }[];
}

export async function ingest(
  deps: { db: Db; llm: LlmClient; embeddings: EmbeddingClient },
  input: { threadId: string; text: string; origin: "looked_up" | "self_authored" },
): Promise<IngestResult> {
  const { db, llm, embeddings } = deps;
  const extracted = await extract({ db, llm }, input.text);
  const resolved = await resolve({ db, embeddings }, extracted, input.threadId, input.origin);
  const connected = await connect({ db, llm }, resolved.created, input.threadId);
  return {
    createdCount: resolved.created.length,
    matchedCount: resolved.matched.length,
    edgeCount: resolved.edgeCount,
    connectionCount: connected.inferredEdgeCount,
    created: resolved.created.map((n) => ({ name: n.name, type: n.type, plane: n.plane })),
    connections: connected.suggestions,
  };
}
