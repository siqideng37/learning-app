# Q&A Chat (Plan 3) — Design

**Date:** 2026-08-04
**Status:** Approved (pending written-spec review)
**Builds on:** Foundation (Plan 1) + Capture Pipeline (Plan 2), both merged. Design
context: `2026-07-13-knowledge-graph-learning-app-design.md`,
`2026-07-13-capture-pipeline-design.md`.

## Purpose

Move the "ask a question → get an answer → ask follow-ups" loop into the app.
The Ask tab becomes a threaded chat: you ask, Claude answers (streaming, grounded
in what you've already learned), and the exchange feeds the same
extract → resolve → connect pipeline that capture uses — so asking questions
grows your knowledge graph. Pasting ready-made chunks (capture) coexists in the
same conversation.

## Scope

**In scope:**
- Unified threaded chat on the Ask tab with an **Ask / Capture toggle**.
- **Ask:** typed question → graph-context retrieval → streaming Claude answer →
  after streaming, the exchange feeds `extract → resolve → connect`.
- **Capture:** pasted chunk / note → absorbed silently (no reply) → same pipeline
  (reuses Plan 2's `runCapture` behavior).
- **Silent graph grounding:** relevant existing nodes retrieved (embedding kNN on
  the question) and passed to Claude as background; answers read normally.
- **Threads:** new question starts a new thread (auto-titled); follow-ups continue
  the current thread with prior turns in context. Thread history is browsable.
- Per-turn, post-answer extraction (you never wait on graph-building to read).

**Deferred (Plan 4):**
- Connections inbox, live nudges (Plan 3 still writes suggestions silently).
- Visual force-directed graph, contradiction detection, JSON export.

## Data Flow

```
Ask tab
 ├─ Thread history — past conversations, newest first, auto-titled
 └─ Active conversation
     ├─ input + [Ask | Capture] toggle
     ├─ ASK:
     │    1. persist user message
     │    2. embed question → kNN over node embeddings → top-K nodes (context)
     │    3. Claude answers, STREAMING, grounded in that context + prior turns
     │    4. persist assistant message
     │    5. AFTER stream completes → extract→resolve→connect on {question, answer}
     └─ CAPTURE:
          1. persist user message (kind rendered as "absorbed")
          2. runCapture pipeline (no assistant reply)
```

- **Streaming:** answers stream token-by-token (Anthropic streaming API).
- **Post-answer extraction:** step 5 runs after the answer is fully streamed, so
  reading is never blocked. On the current localhost dev server this is a
  post-stream server step (or a client-triggered call once the stream ends) —
  the deferred pattern the original spec intended for Q&A.
- **Per-turn:** each Ask turn feeds the graph as it happens.
- **What feeds the graph:** the exchange (question + answer). The answer carries
  the knowledge; the question gives context and marks the user's curiosity.

## New Building Blocks

### LlmClient gains a streaming answer method
Plan 2's `LlmClient` has `extract` and `judgeConnections` (whole-object returns).
Add:
```ts
answer(
  question: string,
  context: { nodes: { name: string; type: string; summary: string }[] },
  history: { role: "user" | "assistant"; content: string }[],
): AsyncIterable<string>;  // yields answer text chunks
```
- `AnthropicLlmClient.answer` uses the Anthropic streaming API; the fake yields
  canned chunks. `extract`/`judgeConnections` are unchanged.
- The `LLM_BASE_URL` override applies here too (provider-agnostic).

### Graph-context retrieval
`retrieveContext(deps, question): Promise<Node[]>` — embed the question, kNN via
`findSimilarNodes` (Plan 2), return top-K (default 5). Empty graph → empty
context (answer fresh).

### Thread + message persistence
Reuses Plan 1's `threads` / `messages` tables. New repo helpers as needed:
`listThreads`, `getThreadMessages`, `setThreadTitle`, `addMessage` (exists).
Auto-title: after the first Ask, set `thread.title` via a cheap short Claude call,
falling back to a trimmed first question.

### API routes
- `POST /api/chat` — body `{ threadId?, mode: "ask"|"capture", text }`. Ask:
  streams the answer (e.g. text/event-stream or a streamed Response), creates the
  thread if absent, then triggers extraction. Capture: runs `runCapture`, returns
  the summary. Creates/returns `threadId`.
- `GET /api/threads` — list threads (id, title, updatedAt).
- `GET /api/threads/[id]` — thread messages.

## UI (Ask tab)

- **Thread history:** sidebar (desktop) / drawer (mobile), newest first, auto-title
  + timestamp; click to reopen. A **New** button starts a fresh thread.
- **Active conversation:** streamed messages with user/assistant styling; input +
  Ask/Capture toggle at the bottom. Capture messages render as a compact
  "absorbed → N nodes / M relationships" line, not an unanswered prompt.
- Follow-ups continue the current thread; Claude sees prior turns.
- Graph and Connections tabs remain as they are (list / placeholder) until Plan 4.

## Testing

- Extend the fake `LlmClient` with `answer` (yields canned chunks); retrieval,
  thread creation, auto-title, and exchange-feeds-pipeline are unit-tested with
  fakes against PGlite — no live network.
- Tests: an Ask turn persists both messages, streams an answer, and triggers
  extraction of the exchange; a Capture message absorbs silently with no assistant
  reply; a follow-up includes prior turns in the next Ask's context; retrieval
  returns relevant nodes (and empty on an empty graph).
- The real streaming `AnthropicLlmClient.answer` gets a thin test: request shaping
  + streamed chunks assemble correctly, against a mocked stream — never live.
- `tsc --noEmit` gate on every task (logic tasks run `npm test`, which doesn't
  type-check).

## Models (configurable)

- Q&A answers + extraction + judgment: `claude-sonnet-5` (via `LLM_MODEL`;
  `LLM_BASE_URL` optional). Auto-title may use the same model with a tiny prompt.
- Embeddings: Voyage `voyage-3.5` (1024-dim), as in Plan 2.

## Open Items (revisit after prototype)

Grounding strength (how many/which nodes to inject), auto-title quality, and
whether follow-up context should include the whole thread or a window — all
first-pass defaults, tunable once we use it on real conversations.
