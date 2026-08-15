import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import { FakeLlmClient } from "@/llm/fake";
import { FakeEmbeddingClient } from "@/embeddings/fake";
import { getThreadMessages, listThreads } from "@/db/repo/graph-repo";
import { prepareAsk, finishAsk } from "./ask";
import type { LlmClient } from "@/llm/types";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  await seedOntology(t.db);
  return t.db;
}
const embeddings = new FakeEmbeddingClient();

describe("ask orchestration", () => {
  it("prepareAsk creates a thread, persists the user message, and returns empty history on turn 1", async () => {
    const db = await freshDb();
    const llm = new FakeLlmClient();
    const prep = await prepareAsk({ db, llm, embeddings }, { text: "what is -polis?" });
    expect(prep.threadId).toBeTruthy();
    expect(prep.isFirstTurn).toBe(true);
    expect(prep.history).toEqual([]);
    const msgs = await getThreadMessages(db, prep.threadId);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].role).toBe("user");
  });

  it("prepareAsk on an existing thread returns prior turns as history", async () => {
    const db = await freshDb();
    const llm = new FakeLlmClient();
    const first = await prepareAsk({ db, llm, embeddings }, { text: "q1" });
    await finishAsk({ db, llm, embeddings }, { threadId: first.threadId, question: "q1", answer: "a1", isFirstTurn: true });
    const second = await prepareAsk({ db, llm, embeddings }, { threadId: first.threadId, text: "q2" });
    expect(second.isFirstTurn).toBe(false);
    expect(second.history).toEqual([
      { role: "user", content: "q1" },
      { role: "assistant", content: "a1" },
    ]);
  });

  it("finishAsk persists the assistant message, ingests the exchange, and titles turn 1", async () => {
    const db = await freshDb();
    const llm = new FakeLlmClient({
      extraction: {
        entities: [{ name: "-polis", type: "Root", plane: "language", summary: "Greek: city", aliases: [] }],
        relationships: [],
      },
    });
    const prep = await prepareAsk({ db, llm, embeddings }, { text: "what does -polis mean?" });
    const result = await finishAsk(
      { db, llm, embeddings },
      { threadId: prep.threadId, question: "what does -polis mean?", answer: "It's Greek for city.", isFirstTurn: true },
    );
    expect(result.createdCount).toBe(1);
    const msgs = await getThreadMessages(db, prep.threadId);
    expect(msgs.map((m) => m.role)).toEqual(["user", "assistant"]);
    const thread = (await listThreads(db)).find((t) => t.id === prep.threadId);
    expect(thread?.title.length).toBeGreaterThan(0); // auto-titled
  });

  it("finishAsk requests the title via the dedicated title() method (not answer()), regardless of the conversation's language", async () => {
    const db = await freshDb();
    const titleCalls: string[] = [];
    const answerCalls: string[] = [];
    const llm: LlmClient = {
      async extract() { return { entities: [], relationships: [] }; },
      async judgeConnections() { return []; },
      async *answer(question) {
        answerCalls.push(question);
        yield "这是希腊语词根，意思是城市。";
      },
      async title(question) {
        titleCalls.push(question);
        return "Polis Root Meaning";
      },
    };
    const question = "你好，什么是-polis？";
    const prep = await prepareAsk({ db, llm, embeddings }, { text: question });
    await finishAsk(
      { db, llm, embeddings },
      { threadId: prep.threadId, question, answer: "这是希腊语词根，意思是城市。", isFirstTurn: true },
    );
    // titling went through the dedicated title() method, not the language-mirroring answer()
    expect(titleCalls).toHaveLength(1);
    expect(titleCalls[0]).toContain(question);
    expect(answerCalls).toHaveLength(0);
    const thread = (await listThreads(db)).find((t) => t.id === prep.threadId);
    expect(thread?.title).toBe("Polis Root Meaning");
  });
});
