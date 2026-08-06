import type { LlmClient } from "@/llm/types";
import type { EmbeddingClient } from "@/embeddings/types";
import { ensureSeeded } from "@/db/ontology/ensure-seeded";
import { createThread } from "@/db/repo/graph-repo";
import { ingest, type IngestResult } from "./ingest";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export interface CaptureSummary extends IngestResult {
  threadId: string;
}

export async function runCapture(
  deps: { db: Db; llm: LlmClient; embeddings: EmbeddingClient },
  input: { text: string; mode: "capture" | "note" },
): Promise<CaptureSummary> {
  const { db } = deps;
  await ensureSeeded(db);
  const thread = await createThread(db, { kind: input.mode });
  const origin = input.mode === "note" ? "self_authored" : "looked_up";
  const result = await ingest(deps, { threadId: thread.id, text: input.text, origin });
  return { threadId: thread.id, ...result };
}
