import type { LlmClient, AnswerContext, ChatTurn } from "@/llm/types";
import type { EmbeddingClient } from "@/embeddings/types";
import { ensureSeeded } from "@/db/ontology/ensure-seeded";
import {
  createThread, addMessage, getThreadMessages, setThreadTitle,
} from "@/db/repo/graph-repo";
import { retrieveContext } from "./retrieve-context";
import { ingest, type IngestResult } from "./ingest";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;
type Deps = { db: Db; llm: LlmClient; embeddings: EmbeddingClient };

const ROLE = (r: string): "user" | "assistant" => (r === "assistant" ? "assistant" : "user");

export async function prepareAsk(
  deps: Deps,
  input: { threadId?: string; text: string },
): Promise<{ threadId: string; context: AnswerContext; history: ChatTurn[]; isFirstTurn: boolean }> {
  const { db } = deps;
  await ensureSeeded(db);

  const threadId = input.threadId ?? (await createThread(db, { kind: "qa" })).id;

  // History = turns BEFORE this new user message.
  const prior = await getThreadMessages(db, threadId);
  const history: ChatTurn[] = prior.map((m) => ({ role: ROLE(m.role), content: m.content }));
  const isFirstTurn = prior.length === 0;

  await addMessage(db, { threadId, role: "user", content: input.text });
  const context = await retrieveContext(deps, input.text);

  return { threadId, context, history, isFirstTurn };
}

function fallbackTitle(question: string): string {
  const t = question.trim().replace(/\s+/g, " ");
  return t.length > 60 ? t.slice(0, 57) + "…" : t;
}

async function makeTitle(deps: Deps, question: string): Promise<string> {
  // Cheap: reuse the answer stream with a titling instruction; fall back to the
  // trimmed question if the model returns nothing.
  try {
    let title = "";
    for await (const chunk of deps.llm.answer(
      `Give a 3-6 word title (no quotes), in English regardless of the conversation's language, ` +
        `for a conversation that starts with: "${question}"`,
      { nodes: [] },
      [],
    )) {
      title += chunk;
    }
    title = title.trim().replace(/^["']|["']$/g, "");
    return title.length > 0 && title.length <= 80 ? title : fallbackTitle(question);
  } catch {
    return fallbackTitle(question);
  }
}

export async function finishAsk(
  deps: Deps,
  input: { threadId: string; question: string; answer: string; isFirstTurn: boolean },
): Promise<IngestResult> {
  const { db } = deps;
  await addMessage(db, { threadId: input.threadId, role: "assistant", content: input.answer });

  if (input.isFirstTurn) {
    await setThreadTitle(db, input.threadId, await makeTitle(deps, input.question));
  }

  return ingest(deps, {
    threadId: input.threadId,
    text: `Q: ${input.question}\n\nA: ${input.answer}`,
    origin: "looked_up",
  });
}
