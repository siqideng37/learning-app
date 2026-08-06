import { describe, it, expect, vi } from "vitest";
import { AnthropicLlmClient } from "./anthropic";

function mockAnthropic(toolInput: unknown) {
  return {
    messages: {
      create: vi.fn(async () => ({
        content: [{ type: "tool_use", name: "record", input: toolInput }],
      })),
    },
  } as never;
}

describe("AnthropicLlmClient", () => {
  it("extract returns parsed entities/relationships from the tool call", async () => {
    const client = mockAnthropic({
      entities: [{ name: "Minneapolis", type: "Place", plane: "world", summary: "", aliases: [] }],
      relationships: [],
    });
    const llm = new AnthropicLlmClient({ apiKey: "k", model: "claude-sonnet-5", client });
    const out = await llm.extract("Minneapolis is in Minnesota", { nodeTypes: ["Place"], relations: [] });
    expect(out.entities[0].name).toBe("Minneapolis");
  });

  it("judgeConnections returns parsed judgments from the tool call", async () => {
    const client = mockAnthropic({
      judgments: [{ candidateId: "n1", related: true, relation: "contains_root", reason: "shared -polis" }],
    });
    const llm = new AnthropicLlmClient({ apiKey: "k", model: "claude-sonnet-5", client });
    const out = await llm.judgeConnections(
      { id: "x", name: "Annapolis" } as never,
      [{ id: "n1", name: "Minneapolis" } as never],
    );
    expect(out[0].candidateId).toBe("n1");
    expect(out[0].related).toBe(true);
  });

  it("answer streams text deltas assembled in order", async () => {
    async function* fakeStream() {
      yield { type: "content_block_delta", delta: { type: "text_delta", text: "Min" } };
      yield { type: "content_block_delta", delta: { type: "text_delta", text: "ne" } };
      yield { type: "message_stop" };
    }
    const client = {
      messages: { create: vi.fn(async (_opts: { stream?: boolean }) => fakeStream()) },
    };
    const llm = new AnthropicLlmClient({ apiKey: "k", model: "claude-sonnet-5", client: client as never });
    const out: string[] = [];
    for await (const c of llm.answer("what is mni?", { nodes: [{ name: "-polis", type: "Root", summary: "Greek: city" }] }, [])) {
      out.push(c);
    }
    expect(out.join("")).toBe("Minne");
    // streaming was requested
    expect(client.messages.create.mock.calls[0][0].stream).toBe(true);
  });

  it("coalesces consecutive same-role turns so the request has alternating roles", async () => {
    async function* fakeStream() {
      yield { type: "content_block_delta", delta: { type: "text_delta", text: "ok" } };
    }
    const create = vi.fn(async (_opts: { messages: { role: string; content: string }[] }) => fakeStream());
    const client = { messages: { create } } as never;
    const llm = new AnthropicLlmClient({ apiKey: "k", model: "claude-sonnet-5", client });
    // history ends with a user turn (an orphan), then we ask another question
    const history = [
      { role: "user" as const, content: "q1" },
      { role: "assistant" as const, content: "a1" },
      { role: "user" as const, content: "orphaned q" },
    ];
    const out: string[] = [];
    for await (const c of llm.answer("q2", { nodes: [] }, history)) out.push(c);
    const sent = create.mock.calls[0][0].messages as { role: string; content: string }[];
    for (let i = 1; i < sent.length; i++) {
      expect(sent[i].role).not.toBe(sent[i - 1].role);
    }
    // the trailing orphan + new question were merged into one user turn
    expect(sent[sent.length - 1].content).toContain("orphaned q");
    expect(sent[sent.length - 1].content).toContain("q2");
  });
});
