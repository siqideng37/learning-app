# Capture & Graph-Building Pipeline (Plan 2) — Design

**Date:** 2026-07-13
**Status:** Approved (pending written-spec review)
**Builds on:** Foundation (Plan 1, merged). Design context:
`2026-07-13-knowledge-graph-learning-app-design.md`.

## Purpose

Deliver the graph-building brain of the app, entered through the simpler door:
**capture**. You paste something you learned (or write your own note), and the
system extracts entities and relationships, resolves them against your existing
graph, and detects non-obvious connections — all silently auto-written. This is
the intellectual core of the product; the streaming Q&A chat (Plan 3) will reuse
this exact pipeline.

## Scope

**In scope:**
- Capture/note entry: `POST /api/capture`.
- Pipeline services: extract → resolve → connect (synchronous, end-to-end).
- `LlmClient` interface + Anthropic implementation (`extract`, `judgeConnections`).
- `EmbeddingClient` interface + Voyage implementation (`embed`).
- `pgvector` column on `nodes` + migration + kNN similarity search.
- Ontology seeding (`db:seed` + idempotent guard) — closes the Plan-1 FK gap.
- Capture UI on the Ask surface: input with Capture/Note toggle, spinner,
  results summary, plus a searchable nodes list with a node detail view.

**Deferred:**
- Streaming Q&A chat (Plan 3).
- Graph visualization, connections inbox, live nudges, contradiction detection,
  JSON export (Plan 4).

## Data Flow

Synchronous, end-to-end:

```
You paste text / write a note
        │  POST /api/capture  { text, mode: "capture" | "note" }
        ▼
  ① Thread created (kind: "capture" | "note")
        ▼
  ② EXTRACT   llm.extract(text) → { entities[], relationships[] }
        ▼
  ③ RESOLVE   each entity → match existing (name/alias + same type) or create new;
             embed new nodes; create explicit edges
        ▼
  ④ CONNECT   for each new node: kNN over embeddings → llm.judgeConnections
             → inferred edges (stored) + connection suggestions (stored)
        ▼
  Returns a summary → Minimal results view
```

The request runs synchronously (spinner while the pipeline runs, then the
results view renders). The spec's deferred-after-answer pattern applies to the
streaming Q&A case (Plan 3), not capture — capture has no stream to defer behind,
and awaiting lets us show exactly what happened.

## New Building Blocks

### LlmClient interface (`src/llm/`)
The seam that keeps Anthropic out of the test suite. Contract:
```ts
export interface LlmClient {
  extract(text: string): Promise<{ entities: ExtractedEntity[]; relationships: ExtractedRelationship[] }>;
  judgeConnections(newNode: Node, candidates: Node[]): Promise<ConnectionJudgment[]>;
}
```
- `AnthropicLlmClient implements LlmClient` — real Claude calls, model
  `claude-sonnet-5` (configurable). Uses a structured output schema for
  extraction.
- Tests inject a fake `LlmClient` returning canned data.

### EmbeddingClient interface (`src/embeddings/`)
```ts
export interface EmbeddingClient {
  embed(texts: string[]): Promise<number[][]>; // 1024-dim vectors
}
```
- `VoyageEmbeddingClient implements EmbeddingClient` — Voyage `voyage-3.5`.
- Tests inject a deterministic fake (stable text→vector, e.g. hash-seeded) so
  kNN is exercised without network.

### pgvector column + migration
- Add `embedding vector(1024)` (nullable) to `nodes`, plus a similarity index.
- The PGlite test harness must load PGlite's official `vector` extension so the
  migration replays in tests. Verified in the plan's first task; if it
  misbehaves, fall back to a representation tests can still exercise kNN against.

### Ontology seeding
- `db:seed` script + an idempotent guard the pipeline invokes on first run, so
  `seedOntology()` (built in Plan 1) actually populates `node_types` /
  `relation_types` before any node is created. Closes the FK gap flagged by
  Plan 1's final review.

## Pipeline Services

Each is a focused, independently testable unit taking clients as parameters.

### Extract (`src/pipeline/extract.ts`)
`extract(llm, text) → { entities, relationships }`.
- Entities: `{ name, type, plane, summary, aliases[] }`; relationships:
  `{ sourceName, relation, targetName, description }`.
- Constrained to the current ontology vocabulary (reuse-first: the prompt is
  given existing type/relation names, proposes new ones only when nothing fits).
- Applies the split rule: decompose a word into roots only when the lexical
  aspect is itself the object of curiosity.

### Resolve (`src/pipeline/resolve.ts`)
`resolve(db, embeddings, extracted) → { created[], matched[], suggestedDuplicates[] }`.
- Per entity: `resolveNodeType` (reuse-first) → `findNodeByName` **within the
  same type** → found = **match** (reuse); else **create** + embed.
- **Conservative merge:** high embedding similarity to a *different* existing
  node with no name match → **suggested duplicate** (stored, never
  auto-merged). Duplicates are a recoverable error; silent bad merges are lossy.
- Relationships: resolve both endpoints to node IDs, `resolveRelationType`,
  `createEdge(kind: "explicit")`.

### Connect (`src/pipeline/connect.ts`)
`connect(db, llm, embeddings, newNodes) → { inferredEdges[], suggestions[] }`.
- Per new node: kNN over embeddings → top-K candidates, drop already-linked →
  `llm.judgeConnections` scores each for **non-obviousness** (shared hub /
  cross-plane bridge = interesting; same-category coincidence = not).
- Real links → **inferred edges** (`kind: "inferred"`). The interesting subset
  also → **connection suggestions** (for the Plan-4 inbox).
- No live nudge UI in this plan; the results view reports how many were flagged.

## UI (on the Ask surface)

- **Capture input:** text box + mode toggle — *Capture* (learned elsewhere) vs.
  *Note* (own thought → `origin: "self_authored"`). Submit POSTs to
  `/api/capture`, shows a spinner.
- **Results view:** summary card — "Added N new nodes, matched M existing, R
  relationships, F connections flagged" — with created/matched nodes as chips
  (name · type · plane) and flagged connections as one-liners.
- **Nodes list:** searchable running list of all nodes (name, type, plane); each
  opens a **detail view** (summary, edges, source threads). This read model
  later becomes the graph's detail panel.
- Graph and Connections tabs remain Plan-1 placeholders.

## Testing

- Extract/resolve/connect: unit-tested with a fake `LlmClient` + deterministic
  fake `EmbeddingClient`, against the PGlite harness.
- Resolve tests lock conservative behavior: same-name-same-type → match;
  same-name-different-type → separate nodes; high-similarity-no-name →
  suggested, not merged.
- Connect tests: shared-hub → inferred edge + suggestion; trivial same-category
  → no suggestion.
- pgvector kNN smoke test under PGlite's `vector` extension (plan task 1).
- `AnthropicLlmClient` / `VoyageEmbeddingClient`: thin tests asserting request
  shaping + response parsing against a mocked HTTP layer — never a live network
  call in CI.

## Models (configurable)

- Extraction + connection judgment: `claude-sonnet-5`.
- Embeddings: Voyage `voyage-3.5` (1024-dim).

## Open Items (revisit after prototype)

Extraction quality, the conservative-merge signals, and connection
non-obviousness scoring are all first-pass defaults to be tuned once we can
paste real inputs and see the results view.
