import type {
  LlmClient, ExtractedEntity, ExtractedRelationship, ConnectionJudgment, Vocabulary,
  AnswerContext, ChatTurn,
} from "./types";
import type { Node } from "@/db/repo/graph-repo";

interface FakeConfig {
  extraction?: { entities: ExtractedEntity[]; relationships: ExtractedRelationship[] };
  judgments?: ConnectionJudgment[];
  answerChunks?: string[];
  title?: string;
}

export class FakeLlmClient implements LlmClient {
  constructor(private config: FakeConfig = {}) {}

  async extract(
    _text: string,
    _vocabulary: Vocabulary,
  ): Promise<{ entities: ExtractedEntity[]; relationships: ExtractedRelationship[] }> {
    return this.config.extraction ?? { entities: [], relationships: [] };
  }

  async judgeConnections(
    _newNode: Node, _candidates: Node[], _vocabulary: Vocabulary,
  ): Promise<ConnectionJudgment[]> {
    return this.config.judgments ?? [];
  }

  async *answer(_question: string, _context: AnswerContext, _history: ChatTurn[]): AsyncIterable<string> {
    for (const chunk of this.config.answerChunks ?? ["This is a canned answer."]) {
      yield chunk;
    }
  }

  async title(_question: string): Promise<string> {
    return this.config.title ?? "Canned Title";
  }
}
