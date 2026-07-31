import type { LlmClient, ExtractedEntity, ExtractedRelationship } from "@/llm/types";
import { loadVocabulary } from "./vocabulary";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;
export { loadVocabulary };

export async function extract(
  deps: { db: Db; llm: LlmClient },
  text: string,
): Promise<{ entities: ExtractedEntity[]; relationships: ExtractedRelationship[] }> {
  const vocabulary = await loadVocabulary(deps.db);
  return deps.llm.extract(text, vocabulary);
}
