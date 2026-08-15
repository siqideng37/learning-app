import { describe, it, expect, vi } from "vitest";
import { AnthropicLlmClient } from "./anthropic";

function mockAnthropic(toolInput: unknown) {
  const create = vi.fn(async (_opts: { messages: { content: string }[] }) => ({
    content: [{ type: "tool_use", name: "record", input: toolInput }],
  }));
  return { create, client: { messages: { create } } as never };
}

describe("AnthropicLlmClient", () => {
  it("extract returns parsed entities/relationships from the tool call", async () => {
    const { client } = mockAnthropic({
      entities: [{ name: "Minneapolis", type: "Place", plane: "world", summary: "", aliases: [] }],
      relationships: [],
    });
    const llm = new AnthropicLlmClient({ apiKey: "k", model: "claude-sonnet-5", client });
    const out = await llm.extract("Minneapolis is in Minnesota", { nodeTypes: ["Place"], relations: [] });
    expect(out.entities[0].name).toBe("Minneapolis");
  });

  it("extract's prompt instructs the model to normalize output to English regardless of source language", async () => {
    const { client, create } = mockAnthropic({ entities: [], relationships: [] });
    const llm = new AnthropicLlmClient({ apiKey: "k", model: "claude-sonnet-5", client });
    await llm.extract("你好，这是中文文本", { nodeTypes: [], relations: [] });
    expect(create.mock.calls[0][0].messages[0].content).toMatch(/in english/i);
  });

  it("judgeConnections returns parsed judgments from the tool call", async () => {
    const { client } = mockAnthropic({
      judgments: [{ candidateId: "n1", related: true, relation: "contains_root", reason: "shared -polis" }],
    });
    const llm = new AnthropicLlmClient({ apiKey: "k", model: "claude-sonnet-5", client });
    const out = await llm.judgeConnections(
      { id: "x", name: "Annapolis" } as never,
      [{ id: "n1", name: "Minneapolis" } as never],
      { nodeTypes: [], relations: [] },
    );
    expect(out[0].candidateId).toBe("n1");
    expect(out[0].related).toBe(true);
  });

  it("judgeConnections' prompt offers the existing relation vocabulary and requires a concise, reusable label", async () => {
    const { client, create } = mockAnthropic({ judgments: [] });
    const llm = new AnthropicLlmClient({ apiKey: "k", model: "claude-sonnet-5", client });
    await llm.judgeConnections(
      { id: "x", name: "Annapolis" } as never,
      [{ id: "n1", name: "Minneapolis" } as never],
      { nodeTypes: [], relations: ["derived_from", "part_of"] },
    );
    const sent = create.mock.calls[0][0].messages[0].content as string;
    expect(sent).toContain("derived_from");
    expect(sent).toContain("part_of");
    expect(sent).toMatch(/short|concise/i);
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

  it("answer's system prompt instructs the model to reply in the question's language", async () => {
    async function* fakeStream() {
      yield { type: "content_block_delta", delta: { type: "text_delta", text: "ok" } };
    }
    const create = vi.fn(async (_opts: { system: string }) => fakeStream());
    const client = { messages: { create } } as never;
    const llm = new AnthropicLlmClient({ apiKey: "k", model: "claude-sonnet-5", client });
    for await (const _chunk of llm.answer("你好吗?", { nodes: [] }, [])) {
      // drain the stream
    }
    expect(create.mock.calls[0][0].system).toMatch(/same language/i);
  });

  it("title returns the text content from a plain (non-streaming) completion", async () => {
    const create = vi.fn(async (_opts: { stream?: boolean }) => ({ content: [{ type: "text", text: "Polis Root Meaning" }] }));
    const client = { messages: { create } } as never;
    const llm = new AnthropicLlmClient({ apiKey: "k", model: "claude-sonnet-5", client });
    const out = await llm.title("what does -polis mean?");
    expect(out).toBe("Polis Root Meaning");
    // titling is a plain one-shot completion, not a stream
    expect(create.mock.calls[0][0].stream).not.toBe(true);
  });

  it("title's system prompt always instructs English, independent of answer()'s language-mirroring prompt", async () => {
    const create = vi.fn(async (_opts: { system: string }) => ({ content: [{ type: "text", text: "ok" }] }));
    const client = { messages: { create } } as never;
    const llm = new AnthropicLlmClient({ apiKey: "k", model: "claude-sonnet-5", client });
    await llm.title("你好吗，这是关于-polis的对话？");
    const system = create.mock.calls[0][0].system as string;
    expect(system).toMatch(/english/i);
    expect(system).not.toMatch(/same language/i);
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
