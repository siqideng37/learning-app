import type {
  LlmClient, ExtractedEntity, ExtractedRelationship, ConnectionJudgment, Vocabulary,
} from "./types";
import type { Node } from "@/db/repo/graph-repo";

interface FakeConfig {
  extraction?: { entities: ExtractedEntity[]; relationships: ExtractedRelationship[] };
  judgments?: ConnectionJudgment[];
}

export class FakeLlmClient implements LlmClient {
  constructor(private config: FakeConfig = {}) {}

  async extract(
    _text: string,
    _vocabulary: Vocabulary,
  ): Promise<{ entities: ExtractedEntity[]; relationships: ExtractedRelationship[] }> {
    return this.config.extraction ?? { entities: [], relationships: [] };
  }

  async judgeConnections(_newNode: Node, _candidates: Node[]): Promise<ConnectionJudgment[]> {
    return this.config.judgments ?? [];
  }
}
