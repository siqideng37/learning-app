import type { Node } from "@/db/repo/graph-repo";

export interface ExtractedEntity {
  name: string;
  type: string;
  plane: string;
  summary: string;
  aliases: string[];
}

export interface ExtractedRelationship {
  sourceName: string;
  relation: string;
  targetName: string;
  description: string;
}

export interface Vocabulary {
  nodeTypes: string[];
  relations: string[];
}

export interface ConnectionJudgment {
  candidateId: string;
  related: boolean;
  relation: string;
  reason: string;
}

export interface AnswerContext {
  nodes: { name: string; type: string; summary: string }[];
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface LlmClient {
  extract(
    text: string,
    vocabulary: Vocabulary,
  ): Promise<{ entities: ExtractedEntity[]; relationships: ExtractedRelationship[] }>;
  judgeConnections(newNode: Node, candidates: Node[], vocabulary: Vocabulary): Promise<ConnectionJudgment[]>;
  answer(question: string, context: AnswerContext, history: ChatTurn[]): AsyncIterable<string>;
  /**
   * Generate a short thread title for a conversation starting with `question`.
   * Always responds in English, regardless of the conversation's language —
   * uses its own dedicated system prompt rather than answer()'s
   * language-mirroring one, so the two instructions never conflict.
   */
  title(question: string): Promise<string>;
}
