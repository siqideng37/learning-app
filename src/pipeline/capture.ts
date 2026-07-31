import type { LlmClient } from "@/llm/types";
import type { EmbeddingClient } from "@/embeddings/types";
import { ensureSeeded } from "@/db/ontology/ensure-seeded";
import { createThread } from "@/db/repo/graph-repo";
import { extract } from "./extract";
import { resolve } from "./resolve";
import { connect } from "./connect";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export interface CaptureSummary {
  threadId: string;
  createdCount: number;
  matchedCount: number;
  edgeCount: number;
  connectionCount: number;
  created: { name: string; type: string; plane: string }[];
  connections: { newNodeName: string; relatedNodeName: string; reason: string }[];
}

export async function runCapture(
  deps: { db: Db; llm: LlmClient; embeddings: EmbeddingClient },
  input: { text: string; mode: "capture" | "note" },
): Promise<CaptureSummary> {
  const { db, llm, embeddings } = deps;
  await ensureSeeded(db);

  const thread = await createThread(db, { kind: input.mode });
  const extracted = await extract({ db, llm }, input.text);

  // Notes are the user's own thoughts → self_authored origin.
  const origin = input.mode === "note" ? "self_authored" : "looked_up";
  const resolved = await resolve({ db, embeddings }, extracted, thread.id, origin);
  const connected = await connect({ db, llm }, resolved.created, thread.id);

  return {
    threadId: thread.id,
    createdCount: resolved.created.length,
    matchedCount: resolved.matched.length,
    edgeCount: resolved.edgeCount,
    connectionCount: connected.inferredEdgeCount,
    created: resolved.created.map((n) => ({ name: n.name, type: n.type, plane: n.plane })),
    connections: connected.suggestions,
  };
}
