import Anthropic from "@anthropic-ai/sdk";
import type {
  LlmClient, ExtractedEntity, ExtractedRelationship, ConnectionJudgment, Vocabulary,
  AnswerContext, ChatTurn,
} from "./types";
import type { Node } from "@/db/repo/graph-repo";

interface ExtractionInput {
  entities: ExtractedEntity[];
  relationships: ExtractedRelationship[];
}
interface JudgmentInput {
  judgments: ConnectionJudgment[];
}

// Anthropic requires strictly alternating roles. Orphaned turns (e.g. a user
// message left behind when a prior answer's stream failed before persisting)
// can produce consecutive same-role messages; merge them so the request is
// always valid.
function coalesceTurns(turns: { role: "user" | "assistant"; content: string }[]) {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const turn of turns) {
    const last = out[out.length - 1];
    if (last && last.role === turn.role) {
      last.content = `${last.content}\n\n${turn.content}`;
    } else {
      out.push({ role: turn.role, content: turn.content });
    }
  }
  return out;
}

function toolInput<T>(message: { content: Array<{ type: string; input?: unknown }> }): T {
  const block = message.content.find((b) => b.type === "tool_use");
  if (!block || block.input === undefined) {
    throw new Error("Anthropic response missing tool_use block");
  }
  return block.input as T;
}

function textContent(message: { content: Array<{ type: string; text?: string }> }): string {
  const block = message.content.find((b) => b.type === "text");
  return block?.text ?? "";
}

export class AnthropicLlmClient implements LlmClient {
  private client: Anthropic;
  private model: string;

  constructor(opts: { apiKey: string; model: string; baseURL?: string; client?: Anthropic }) {
    this.client = opts.client ?? new Anthropic({ apiKey: opts.apiKey, baseURL: opts.baseURL });
    this.model = opts.model;
  }

  async extract(text: string, vocabulary: Vocabulary): Promise<ExtractionInput> {
    const message = await this.client.messages.create({
      model: this.model,
      max_tokens: 2048,
      tools: [
        {
          name: "record",
          description: "Record entities and relationships extracted from the text.",
          input_schema: {
            type: "object",
            properties: {
              entities: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    type: { type: "string" },
                    plane: { type: "string", enum: ["world", "language"] },
                    summary: { type: "string" },
                    aliases: { type: "array", items: { type: "string" } },
                  },
                  required: ["name", "type", "plane", "summary", "aliases"],
                },
              },
              relationships: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    sourceName: { type: "string" },
                    relation: { type: "string" },
                    targetName: { type: "string" },
                    description: { type: "string" },
                  },
                  required: ["sourceName", "relation", "targetName", "description"],
                },
              },
            },
            required: ["entities", "relationships"],
          },
        },
      ],
      tool_choice: { type: "tool", name: "record" },
      messages: [
        {
          role: "user",
          content:
            `Extract entities and relationships from the text below for a personal knowledge graph.\n` +
            `Reuse these existing entity types when they fit: ${vocabulary.nodeTypes.join(", ") || "(none yet)"}.\n` +
            `Reuse these existing relations when they fit: ${vocabulary.relations.join(", ") || "(none yet)"}.\n` +
            `Only decompose a word into roots when the text is specifically about the word's meaning/origin.\n` +
            `Always write entity names, types, summaries, and relationship descriptions in English, ` +
            `regardless of the language the source text is written in.\n\n` +
            `TEXT:\n${text}`,
        },
      ],
    });
    return toolInput<ExtractionInput>(message);
  }

  async judgeConnections(
    newNode: Node, candidates: Node[], vocabulary: Vocabulary,
  ): Promise<ConnectionJudgment[]> {
    const message = await this.client.messages.create({
      model: this.model,
      max_tokens: 2048,
      tools: [
        {
          name: "record",
          description: "Record which candidate nodes are meaningfully, non-obviously connected to the new node.",
          input_schema: {
            type: "object",
            properties: {
              judgments: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    candidateId: { type: "string" },
                    related: { type: "boolean" },
                    relation: { type: "string" },
                    reason: { type: "string" },
                  },
                  required: ["candidateId", "related", "relation", "reason"],
                },
              },
            },
            required: ["judgments"],
          },
        },
      ],
      tool_choice: { type: "tool", name: "record" },
      messages: [
        {
          role: "user",
          content:
            `New node: "${newNode.name}" (${newNode.type}). Candidates:\n` +
            candidates.map((c) => `- id=${c.id} "${c.name}" (${c.type}): ${c.summary}`).join("\n") +
            `\n\nMark a candidate related ONLY if the connection is meaningful and non-obvious ` +
            `(a shared root/hub, a surprising cross-domain bridge). A mere same-category coincidence is NOT related.\n` +
            `Reuse one of these existing relations when it fits: ${vocabulary.relations.join(", ") || "(none yet)"}.\n` +
            `The "relation" field must be a short, concise, reusable relation-type label ` +
            `(e.g. "derived_from", "part_of") — never a full sentence. Put any explanation in "reason" instead.`,
        },
      ],
    });
    return toolInput<JudgmentInput>(message).judgments;
  }

  async *answer(question: string, context: AnswerContext, history: ChatTurn[]): AsyncIterable<string> {
    const grounding = context.nodes.length
      ? "Relevant things this person has already learned (build on these, stay consistent):\n" +
        context.nodes.map((n) => `- ${n.name} (${n.type}): ${n.summary}`).join("\n")
      : "";
    const turns = coalesceTurns([
      ...history.map((h) => ({ role: h.role, content: h.content })),
      { role: "user" as const, content: question },
    ]);
    const stream = await this.client.messages.create({
      model: this.model,
      max_tokens: 1024,
      system:
        "You are a concise, friendly tutor helping the user build a personal knowledge graph. " +
        "Answer clearly and briefly. Respond in the same language the user's question is written in. " +
        grounding,
      messages: turns,
      stream: true,
    });
    for await (const event of stream as AsyncIterable<{ type: string; delta?: { type: string; text?: string } }>) {
      if (event.type === "content_block_delta" && event.delta?.type === "text_delta" && event.delta.text) {
        yield event.delta.text;
      }
    }
  }

  async title(question: string): Promise<string> {
    const message = await this.client.messages.create({
      model: this.model,
      max_tokens: 60,
      system:
        "You write short titles for conversations in a personal knowledge-graph app. " +
        "Respond with ONLY a 3-6 word title (no quotes, no punctuation at the end). " +
        "Always write the title in English, regardless of the language the conversation is in.",
      messages: [
        { role: "user", content: `Conversation starts with: "${question}"` },
      ],
    });
    return textContent(message);
  }
}
