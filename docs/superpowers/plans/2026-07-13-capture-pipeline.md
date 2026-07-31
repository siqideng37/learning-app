# Capture & Graph-Building Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** You paste text (or write a note) and the system extracts entities + relationships, conservatively resolves them into your existing graph, embeds new nodes, and detects non-obvious connections — showing you a results summary and a browsable nodes list.

**Architecture:** A synchronous `POST /api/capture` runs a three-stage pipeline (extract → resolve → connect) built on Plan 1's repository + ontology. External APIs (Claude, Voyage) sit behind `LlmClient` / `EmbeddingClient` interfaces so the whole pipeline is unit-tested offline with injected fakes. Embeddings live in a `pgvector` column; similarity search uses cosine distance. All new services take their clients and `db` as parameters (dependency injection); the route wires the real clients.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Drizzle ORM + `pgvector`, `@electric-sql/pglite` (+ its `vector` extension) for tests, Anthropic SDK (`@anthropic-ai/sdk`), Voyage HTTP API, Vitest, Zod.

## Global Constraints

- **TypeScript** `strict: true`; no `any` in committed code.
- **All DB access goes through the repository layer** (`src/db/repo/*`, `src/db/ontology/*`). No raw Drizzle in routes/components/services except inside repo functions.
- **External APIs only behind interfaces:** `LlmClient` (`src/llm/`) and `EmbeddingClient` (`src/embeddings/`). Services and the pipeline depend on the interface types, never on a concrete client. Tests inject fakes — **never a live network call in the test suite.**
- **Conservative resolution:** auto-merge ONLY on exact/alias name match within the SAME node type. Embedding similarity may only *suggest* a duplicate (stored), never silently merge. Never merge across different types.
- **Edge kinds:** relationships from the text → `kind: "explicit"`; connections inferred by `judgeConnections` → `kind: "inferred"`.
- **Embeddings:** Voyage `voyage-3.5`, 1024 dimensions. Cosine distance for kNN.
- **Models (configurable, with defaults):** LLM `claude-sonnet-5`; embeddings `voyage-3.5`.
- **Test DB:** in-memory PGlite with the `vector` extension loaded. Never require a live Postgres for `npm test`.
- **Reuse Plan 1 patterns:** `Db = Database | TestDb` union as the first param of repo functions; `createTestDb()` harness; `seedOntology()` before creating nodes in tests.
- **Frequent commits:** one per task minimum.

---

### Task 1: Add pgvector embedding column, migration, and PGlite vector harness

**Files:**
- Modify: `src/db/schema.ts` (add `embedding` column + index to `nodes`)
- Create: `drizzle/0001_*.sql` (generated + hand-edited to add the extension)
- Modify: `src/db/testing/test-db.ts` (load PGlite `vector` extension)
- Create: `src/db/testing/vector.test.ts` (kNN smoke test)

**Interfaces:**
- Consumes: Plan 1 `nodes` table, `createTestDb()`.
- Produces: `nodes.embedding` column (`vector(1024)`, nullable) usable for cosine-distance kNN under both Neon and PGlite. The test harness now supports the `vector` extension.

- [ ] **Step 1: Add the embedding column and index to the schema**

In `src/db/schema.ts`, add the import and the column. At the top imports add `vector` and `index` (index already imported). Update the import line:
```ts
import {
  pgTable, uuid, text, timestamp, jsonb, index, vector,
} from "drizzle-orm/pg-core";
```
Inside the `nodes` table definition, add this column after `aliases`:
```ts
    embedding: vector("embedding", { dimensions: 1024 }),
```
Do **not** add a vector index. The `<=>` cosine-distance ordering works without
one (sequential scan — correct and fast enough at personal scale), and an HNSW
index may not be supported by PGlite's `vector` extension, which would break the
migration replay in the test harness. A production index can be added in a later
plan once the graph is large. (`vector` is the only new import needed on the
`drizzle-orm/pg-core` line; `index` is already imported from Plan 1.)

- [ ] **Step 2: Generate the migration**

Run: `DATABASE_URL="postgresql://u:p@localhost:5432/db" npx drizzle-kit generate`
Expected: a new `drizzle/0001_*.sql` adding the `embedding` column to `nodes` (no index).

- [ ] **Step 3: Prepend the extension creation to the new migration**

Open the generated `drizzle/0001_*.sql`. Add this as the VERY FIRST line (before the `ALTER TABLE`), so the `vector` type and index ops exist:
```sql
CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
```
(The HNSW index requires the extension; Neon and PGlite both support `CREATE EXTENSION IF NOT EXISTS vector`.)

- [ ] **Step 4: Load the vector extension in the PGlite harness**

In `src/db/testing/test-db.ts`, change the PGlite import and construction. Replace the existing `import { PGlite } from "@electric-sql/pglite";` and `const client = new PGlite();` with:
```ts
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
// ...
  const client = new PGlite({ extensions: { vector } });
```
Leave the SQL-replay logic unchanged — it will now execute the `CREATE EXTENSION` statement from migration 0001.

- [ ] **Step 5: Write the kNN smoke test**

`src/db/testing/vector.test.ts`:
```ts
import { describe, it, expect, afterEach } from "vitest";
import { sql } from "drizzle-orm";
import { createTestDb } from "./test-db";
import { seedOntology } from "@/db/ontology/registry";
import { nodes } from "@/db/schema";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

describe("pgvector kNN under PGlite", () => {
  it("orders nodes by cosine distance to a query vector", async () => {
    const t = await createTestDb();
    close = t.close;
    const db = t.db;
    await seedOntology(db);

    const v = (a: number, b: number) => [a, b, ...Array(1022).fill(0)];
    await db.insert(nodes).values([
      { name: "A", normalizedName: "a", type: "Concept", plane: "world", embedding: v(1, 0) },
      { name: "B", normalizedName: "b", type: "Concept", plane: "world", embedding: v(0, 1) },
    ]);

    const query = v(0.9, 0.1);
    const rows = await db
      .select({ name: nodes.name })
      .from(nodes)
      .orderBy(sql`${nodes.embedding} <=> ${JSON.stringify(query)}::vector`)
      .limit(2);

    expect(rows.map((r) => r.name)).toEqual(["A", "B"]);
  });
});
```

- [ ] **Step 6: Run the smoke test**

Run: `npm test -- vector`
Expected: PASS. If the `vector` extension fails to load or `<=>` errors under PGlite, STOP and report BLOCKED with the exact error — do not silently drop the embedding column. Fallback to discuss: store embeddings and compute cosine distance in SQL via a manual expression, or pin a PGlite version with working vector support.

- [ ] **Step 7: Run the full suite and commit**

Run: `npm test`
Expected: all prior tests still pass + the new vector test.

```bash
git add src/db/schema.ts drizzle/ src/db/testing/test-db.ts src/db/testing/vector.test.ts
git commit -m "feat: pgvector embedding column, migration, and PGlite vector test harness"
```

---

### Task 2: Ontology seeding script and idempotent guard

**Files:**
- Create: `src/db/ontology/ensure-seeded.ts`
- Create: `src/db/ontology/ensure-seeded.test.ts`
- Create: `scripts/seed.ts`
- Modify: `package.json` (add `db:seed` script)

**Interfaces:**
- Consumes: `seedOntology(db)` (Plan 1), `nodeTypes` table, `getDb()`.
- Produces: `ensureSeeded(db): Promise<void>` — seeds only if the ontology is empty; safe to call on every capture. `npm run db:seed` seeds a real database.

- [ ] **Step 1: Write the failing test**

`src/db/ontology/ensure-seeded.test.ts`:
```ts
import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { nodeTypes } from "@/db/schema";
import { ensureSeeded } from "./ensure-seeded";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  return t.db;
}

describe("ensureSeeded", () => {
  it("seeds when the ontology is empty", async () => {
    const db = await freshDb();
    await ensureSeeded(db);
    expect(await db.select().from(nodeTypes)).toHaveLength(9);
  });

  it("is a no-op when already seeded (no duplication)", async () => {
    const db = await freshDb();
    await ensureSeeded(db);
    await ensureSeeded(db);
    expect(await db.select().from(nodeTypes)).toHaveLength(9);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test -- ensure-seeded`
Expected: FAIL — cannot find module `./ensure-seeded`.

- [ ] **Step 3: Implement `ensure-seeded.ts`**

`src/db/ontology/ensure-seeded.ts`:
```ts
import { nodeTypes } from "@/db/schema";
import { seedOntology } from "./registry";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export async function ensureSeeded(db: Db): Promise<void> {
  const existing = await db.select({ name: nodeTypes.name }).from(nodeTypes).limit(1);
  if (existing.length === 0) {
    await seedOntology(db);
  }
}
```

- [ ] **Step 4: Run it and watch it pass**

Run: `npm test -- ensure-seeded`
Expected: PASS (2 tests).

- [ ] **Step 5: Write the seed script**

`scripts/seed.ts`:
```ts
import { getDb } from "@/db/client";
import { seedOntology } from "@/db/ontology/registry";

async function main() {
  await seedOntology(getDb());
  console.log("Ontology seeded.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

Add to `package.json` scripts:
```json
    "db:seed": "tsx scripts/seed.ts",
```
Install the runner: `npm install -D tsx`

- [ ] **Step 6: Commit**

```bash
git add src/db/ontology/ensure-seeded.ts src/db/ontology/ensure-seeded.test.ts scripts/seed.ts package.json package-lock.json
git commit -m "feat: ontology ensureSeeded guard and db:seed script"
```

---

### Task 3: Extend environment config with API keys and model settings

**Files:**
- Modify: `src/config/env.ts`
- Modify: `src/config/env.test.ts`
- Modify: `.env.example`

**Interfaces:**
- Consumes: Plan 1 `loadEnv`/`env`.
- Produces: `Env` gains `anthropicApiKey: string`, `voyageApiKey: string`, `llmModel: string` (default `"claude-sonnet-5"`), `embeddingModel: string` (default `"voyage-3.5"`).

- [ ] **Step 1: Update the env test for the new required keys**

In `src/config/env.test.ts`, update the happy-path test to include the two new required keys and assert the new fields (including model defaults). Replace the first test with:
```ts
  it("returns parsed config with model defaults", () => {
    const env = loadEnv({
      DATABASE_URL: "postgresql://u:p@h/db",
      APP_PASSWORD: "secret",
      AUTH_SECRET: "x".repeat(32),
      ANTHROPIC_API_KEY: "sk-ant-xxx",
      VOYAGE_API_KEY: "pa-xxx",
    });
    expect(env).toEqual({
      databaseUrl: "postgresql://u:p@h/db",
      appPassword: "secret",
      authSecret: "x".repeat(32),
      anthropicApiKey: "sk-ant-xxx",
      voyageApiKey: "pa-xxx",
      llmModel: "claude-sonnet-5",
      embeddingModel: "voyage-3.5",
    });
  });

  it("honors model overrides", () => {
    const env = loadEnv({
      DATABASE_URL: "x", APP_PASSWORD: "y", AUTH_SECRET: "z".repeat(32),
      ANTHROPIC_API_KEY: "a", VOYAGE_API_KEY: "b",
      LLM_MODEL: "claude-opus-4-8", EMBEDDING_MODEL: "voyage-3.5-lite",
    });
    expect(env.llmModel).toBe("claude-opus-4-8");
    expect(env.embeddingModel).toBe("voyage-3.5-lite");
  });
```
In the "throws listing all missing keys" test, update the regex to also require the new keys:
```ts
    expect(() => loadEnv({})).toThrowError(/DATABASE_URL.*APP_PASSWORD.*AUTH_SECRET.*ANTHROPIC_API_KEY.*VOYAGE_API_KEY/s);
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test -- env`
Expected: FAIL — new fields/keys not present.

- [ ] **Step 3: Extend the schema and Env**

In `src/config/env.ts`, extend the Zod schema and the `Env` interface and mapping:
```ts
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_PASSWORD: z.string().min(1),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  ANTHROPIC_API_KEY: z.string().min(1),
  VOYAGE_API_KEY: z.string().min(1),
  LLM_MODEL: z.string().min(1).default("claude-sonnet-5"),
  EMBEDDING_MODEL: z.string().min(1).default("voyage-3.5"),
});

export interface Env {
  databaseUrl: string;
  appPassword: string;
  authSecret: string;
  anthropicApiKey: string;
  voyageApiKey: string;
  llmModel: string;
  embeddingModel: string;
}
```
Update the return in `loadEnv`:
```ts
  return {
    databaseUrl: parsed.data.DATABASE_URL,
    appPassword: parsed.data.APP_PASSWORD,
    authSecret: parsed.data.AUTH_SECRET,
    anthropicApiKey: parsed.data.ANTHROPIC_API_KEY,
    voyageApiKey: parsed.data.VOYAGE_API_KEY,
    llmModel: parsed.data.LLM_MODEL,
    embeddingModel: parsed.data.EMBEDDING_MODEL,
  };
```

- [ ] **Step 4: Run it and watch it pass**

Run: `npm test -- env`
Expected: PASS.

- [ ] **Step 5: Update `.env.example` and commit**

Append to `.env.example`:
```
ANTHROPIC_API_KEY=sk-ant-...
VOYAGE_API_KEY=pa-...
# Optional overrides:
# LLM_MODEL=claude-sonnet-5
# EMBEDDING_MODEL=voyage-3.5
```

```bash
git add src/config/env.ts src/config/env.test.ts .env.example
git commit -m "feat: env config for Anthropic/Voyage keys and model settings"
```

---

### Task 4: EmbeddingClient interface, fake, and Voyage implementation

**Files:**
- Create: `src/embeddings/types.ts`
- Create: `src/embeddings/fake.ts`
- Create: `src/embeddings/fake.test.ts`
- Create: `src/embeddings/voyage.ts`
- Create: `src/embeddings/voyage.test.ts`

**Interfaces:**
- Consumes: `env()`.
- Produces:
  - `EmbeddingClient` interface: `embed(texts: string[]): Promise<number[][]>` (each vector length 1024).
  - `FakeEmbeddingClient` — deterministic: same text → same vector.
  - `VoyageEmbeddingClient` — calls Voyage; constructor `(opts: { apiKey: string; model: string; fetchImpl?: typeof fetch })`.

- [ ] **Step 1: Define the interface**

`src/embeddings/types.ts`:
```ts
export const EMBEDDING_DIMENSIONS = 1024;

export interface EmbeddingClient {
  embed(texts: string[]): Promise<number[][]>;
}
```

- [ ] **Step 2: Write the fake's failing test**

`src/embeddings/fake.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { FakeEmbeddingClient } from "./fake";
import { EMBEDDING_DIMENSIONS } from "./types";

describe("FakeEmbeddingClient", () => {
  it("returns a 1024-dim vector per input", async () => {
    const c = new FakeEmbeddingClient();
    const out = await c.embed(["hello", "world"]);
    expect(out).toHaveLength(2);
    expect(out[0]).toHaveLength(EMBEDDING_DIMENSIONS);
  });

  it("is deterministic: same text → same vector", async () => {
    const c = new FakeEmbeddingClient();
    const [a] = await c.embed(["minneapolis"]);
    const [b] = await c.embed(["minneapolis"]);
    expect(a).toEqual(b);
  });

  it("differs for different text", async () => {
    const c = new FakeEmbeddingClient();
    const [a] = await c.embed(["a"]);
    const [b] = await c.embed(["b"]);
    expect(a).not.toEqual(b);
  });
});
```

- [ ] **Step 3: Run it fail, then implement the fake**

Run: `npm test -- embeddings/fake` → FAIL (module missing).

`src/embeddings/fake.ts`:
```ts
import { EMBEDDING_DIMENSIONS, type EmbeddingClient } from "./types";

// Deterministic hash-seeded pseudo-embedding. Not semantic — just stable and
// distinct per string, which is all the pipeline tests need.
function seededVector(text: string): number[] {
  let seed = 2166136261;
  for (let i = 0; i < text.length; i++) {
    seed ^= text.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const out: number[] = [];
  let x = seed >>> 0;
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    out.push((x / 0xffffffff) * 2 - 1);
  }
  return out;
}

export class FakeEmbeddingClient implements EmbeddingClient {
  async embed(texts: string[]): Promise<number[][]> {
    return texts.map(seededVector);
  }
}
```

Run: `npm test -- embeddings/fake` → PASS.

- [ ] **Step 4: Write the Voyage client's failing test (mocked HTTP)**

`src/embeddings/voyage.test.ts`:
```ts
import { describe, it, expect, vi } from "vitest";
import { VoyageEmbeddingClient } from "./voyage";

describe("VoyageEmbeddingClient", () => {
  it("POSTs texts and parses the returned vectors", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({ data: [{ embedding: [0.1, 0.2] }, { embedding: [0.3, 0.4] }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    const c = new VoyageEmbeddingClient({ apiKey: "pa-x", model: "voyage-3.5", fetchImpl });
    const out = await c.embed(["a", "b"]);

    expect(out).toEqual([[0.1, 0.2], [0.3, 0.4]]);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.voyageai.com/v1/embeddings");
    expect(init.headers.Authorization).toBe("Bearer pa-x");
    expect(JSON.parse(init.body)).toEqual({ input: ["a", "b"], model: "voyage-3.5" });
  });

  it("throws on a non-200 response", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 500 }));
    const c = new VoyageEmbeddingClient({ apiKey: "pa-x", model: "voyage-3.5", fetchImpl });
    await expect(c.embed(["a"])).rejects.toThrow(/Voyage/);
  });
});
```

- [ ] **Step 5: Run it fail, then implement the Voyage client**

Run: `npm test -- embeddings/voyage` → FAIL (module missing).

`src/embeddings/voyage.ts`:
```ts
import type { EmbeddingClient } from "./types";

interface VoyageResponse {
  data: { embedding: number[] }[];
}

export class VoyageEmbeddingClient implements EmbeddingClient {
  private apiKey: string;
  private model: string;
  private fetchImpl: typeof fetch;

  constructor(opts: { apiKey: string; model: string; fetchImpl?: typeof fetch }) {
    this.apiKey = opts.apiKey;
    this.model = opts.model;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async embed(texts: string[]): Promise<number[][]> {
    const res = await this.fetchImpl("https://api.voyageai.com/v1/embeddings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ input: texts, model: this.model }),
    });
    if (!res.ok) {
      throw new Error(`Voyage embedding request failed: ${res.status}`);
    }
    const json = (await res.json()) as VoyageResponse;
    return json.data.map((d) => d.embedding);
  }
}
```

Run: `npm test -- embeddings/voyage` → PASS.

- [ ] **Step 6: Commit**

```bash
git add src/embeddings/
git commit -m "feat: EmbeddingClient interface, deterministic fake, Voyage client"
```

---

### Task 5: LlmClient interface, shared types, fake, and Anthropic implementation

**Files:**
- Create: `src/llm/types.ts`
- Create: `src/llm/fake.ts`
- Create: `src/llm/fake.test.ts`
- Create: `src/llm/anthropic.ts`
- Create: `src/llm/anthropic.test.ts`

**Interfaces:**
- Consumes: `env()`, `Node` type from `@/db/repo/graph-repo`.
- Produces:
  - Types: `ExtractedEntity { name; type; plane; summary; aliases }`, `ExtractedRelationship { sourceName; relation; targetName; description }`, `Vocabulary { nodeTypes: string[]; relations: string[] }`, `ConnectionJudgment { candidateId: string; related: boolean; relation: string; reason: string }`.
  - `LlmClient` interface: `extract(text, vocabulary): Promise<{ entities; relationships }>` and `judgeConnections(newNode, candidates): Promise<ConnectionJudgment[]>`.
  - `FakeLlmClient` — constructed with canned results for assertions.
  - `AnthropicLlmClient` — constructor `(opts: { apiKey; model; client?: Anthropic })`; uses tool/structured output for both methods.

- [ ] **Step 1: Install the Anthropic SDK**

Run: `npm install @anthropic-ai/sdk`

- [ ] **Step 2: Define the shared types and interface**

`src/llm/types.ts`:
```ts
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

export interface LlmClient {
  extract(
    text: string,
    vocabulary: Vocabulary,
  ): Promise<{ entities: ExtractedEntity[]; relationships: ExtractedRelationship[] }>;
  judgeConnections(newNode: Node, candidates: Node[]): Promise<ConnectionJudgment[]>;
}
```

- [ ] **Step 3: Write the fake's failing test**

`src/llm/fake.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { FakeLlmClient } from "./fake";

describe("FakeLlmClient", () => {
  it("returns its canned extraction", async () => {
    const fake = new FakeLlmClient({
      extraction: {
        entities: [{ name: "-polis", type: "Root", plane: "language", summary: "Greek: city", aliases: ["polis"] }],
        relationships: [],
      },
    });
    const out = await fake.extract("what is -polis", { nodeTypes: [], relations: [] });
    expect(out.entities[0].name).toBe("-polis");
  });

  it("returns its canned judgments", async () => {
    const fake = new FakeLlmClient({
      judgments: [{ candidateId: "n1", related: true, relation: "contains_root", reason: "shared root" }],
    });
    const out = await fake.judgeConnections(
      { id: "x" } as never, [{ id: "n1" } as never],
    );
    expect(out[0].related).toBe(true);
  });
});
```

- [ ] **Step 4: Run it fail, then implement the fake**

Run: `npm test -- llm/fake` → FAIL.

`src/llm/fake.ts`:
```ts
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
```

Run: `npm test -- llm/fake` → PASS.

- [ ] **Step 5: Write the Anthropic client's failing test (mocked SDK)**

`src/llm/anthropic.test.ts`:
```ts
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
});
```

- [ ] **Step 6: Run it fail, then implement the Anthropic client**

Run: `npm test -- llm/anthropic` → FAIL.

`src/llm/anthropic.ts`:
```ts
import Anthropic from "@anthropic-ai/sdk";
import type {
  LlmClient, ExtractedEntity, ExtractedRelationship, ConnectionJudgment, Vocabulary,
} from "./types";
import type { Node } from "@/db/repo/graph-repo";

interface ExtractionInput {
  entities: ExtractedEntity[];
  relationships: ExtractedRelationship[];
}
interface JudgmentInput {
  judgments: ConnectionJudgment[];
}

function toolInput<T>(message: { content: Array<{ type: string; input?: unknown }> }): T {
  const block = message.content.find((b) => b.type === "tool_use");
  if (!block || block.input === undefined) {
    throw new Error("Anthropic response missing tool_use block");
  }
  return block.input as T;
}

export class AnthropicLlmClient implements LlmClient {
  private client: Anthropic;
  private model: string;

  constructor(opts: { apiKey: string; model: string; client?: Anthropic }) {
    this.client = opts.client ?? new Anthropic({ apiKey: opts.apiKey });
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
            `Only decompose a word into roots when the text is specifically about the word's meaning/origin.\n\n` +
            `TEXT:\n${text}`,
        },
      ],
    });
    return toolInput<ExtractionInput>(message);
  }

  async judgeConnections(newNode: Node, candidates: Node[]): Promise<ConnectionJudgment[]> {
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
            `(a shared root/hub, a surprising cross-domain bridge). A mere same-category coincidence is NOT related.`,
        },
      ],
    });
    return toolInput<JudgmentInput>(message).judgments;
  }
}
```

Run: `npm test -- llm/anthropic` → PASS.

- [ ] **Step 7: Commit**

```bash
git add src/llm/ package.json package-lock.json
git commit -m "feat: LlmClient interface, fake, and Anthropic extract/judge client"
```

---

### Task 6: Repository additions for the pipeline

**Files:**
- Modify: `src/db/repo/graph-repo.ts`
- Modify: `src/db/repo/graph-repo.test.ts`
- Create: `src/db/repo/suggestions-repo.ts`
- Create: `src/db/repo/suggestions-repo.test.ts`

**Interfaces:**
- Consumes: Plan 1 repo, `nodes`/`edges`/`connectionSuggestions` tables.
- Produces (in `graph-repo.ts`):
  - `findNodeByNameAndType(db, name, type): Promise<Node | null>`
  - `updateNodeEmbedding(db, nodeId, embedding: number[]): Promise<void>`
  - `findSimilarNodes(db, embedding: number[], opts: { limit: number; excludeIds: string[] }): Promise<Node[]>`
  - `listNodes(db, search?): Promise<Node[]>`
  - `getNodeWithEdges(db, id): Promise<{ node: Node; edges: EdgeWithNodes[] } | null>` where `EdgeWithNodes = Edge & { sourceName: string; targetName: string }`
- Produces (in `suggestions-repo.ts`):
  - `createConnectionSuggestion(db, { newNodeId, relatedNodeId, reason }): Promise<ConnectionSuggestion>` (type via `$inferSelect`).

- [ ] **Step 1: Write the failing repo tests**

Append to `src/db/repo/graph-repo.test.ts`:
```ts
import {
  findNodeByNameAndType, updateNodeEmbedding, findSimilarNodes, listNodes, getNodeWithEdges,
} from "./graph-repo";

describe("pipeline repository additions", () => {
  it("findNodeByNameAndType matches only within the same type", async () => {
    const db = await freshDb();
    await createNode(db, { name: "Paris", type: "Place", plane: "world" });
    expect((await findNodeByNameAndType(db, "paris", "Place"))?.name).toBe("Paris");
    expect(await findNodeByNameAndType(db, "paris", "Person")).toBeNull();
  });

  it("updateNodeEmbedding then findSimilarNodes ranks by cosine distance", async () => {
    const db = await freshDb();
    const a = await createNode(db, { name: "A", type: "Concept", plane: "world" });
    const b = await createNode(db, { name: "B", type: "Concept", plane: "world" });
    const v = (x: number, y: number) => [x, y, ...Array(1022).fill(0)];
    await updateNodeEmbedding(db, a.id, v(1, 0));
    await updateNodeEmbedding(db, b.id, v(0, 1));
    const near = await findSimilarNodes(db, v(0.9, 0.1), { limit: 1, excludeIds: [] });
    expect(near[0].name).toBe("A");
  });

  it("findSimilarNodes excludes given ids and unembedded nodes", async () => {
    const db = await freshDb();
    const a = await createNode(db, { name: "A", type: "Concept", plane: "world" });
    const v = (x: number) => [x, ...Array(1023).fill(0)];
    await updateNodeEmbedding(db, a.id, v(1));
    expect(await findSimilarNodes(db, v(1), { limit: 5, excludeIds: [a.id] })).toHaveLength(0);
  });

  it("listNodes filters by case-insensitive search", async () => {
    const db = await freshDb();
    await createNode(db, { name: "Minneapolis", type: "Place", plane: "world" });
    await createNode(db, { name: "Paris", type: "Place", plane: "world" });
    expect(await listNodes(db, "minne")).toHaveLength(1);
    expect(await listNodes(db)).toHaveLength(2);
  });

  it("getNodeWithEdges returns the node and its edges with endpoint names", async () => {
    const db = await freshDb();
    const a = await createNode(db, { name: "Minneapolis", type: "Word", plane: "language" });
    const b = await createNode(db, { name: "-polis", type: "Root", plane: "language" });
    await createEdge(db, { sourceId: a.id, targetId: b.id, relation: "contains_root" });
    const detail = await getNodeWithEdges(db, a.id);
    expect(detail?.node.name).toBe("Minneapolis");
    expect(detail?.edges[0].targetName).toBe("-polis");
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test -- graph-repo` → FAIL (functions missing).

- [ ] **Step 3: Implement the additions in `graph-repo.ts`**

Update the imports at the top of `src/db/repo/graph-repo.ts`. Plan 1 already imports `{ eq, or, sql } from "drizzle-orm"` — extend that SAME import (do not add a second `drizzle-orm` import or duplicate `eq`/`or`/`sql`) so it reads:
```ts
import { eq, or, sql, and, asc, desc, ilike, notInArray, isNotNull } from "drizzle-orm";
```
And add the `alias` import from pg-core (extend the existing `drizzle-orm/pg-core` import if present, else add it):
```ts
import { alias } from "drizzle-orm/pg-core";
```
Add the type and functions at the end of the file:
```ts
export type EdgeWithNodes = Edge & { sourceName: string; targetName: string };

export async function findNodeByNameAndType(
  db: Db, name: string, type: string,
): Promise<Node | null> {
  const norm = normalizeName(name);
  const rows = await db
    .select()
    .from(nodes)
    .where(and(eq(nodes.type, type), eq(nodes.normalizedName, norm)))
    .limit(1);
  return rows[0] ?? null;
}

export async function updateNodeEmbedding(
  db: Db, nodeId: string, embedding: number[],
): Promise<void> {
  await db.update(nodes).set({ embedding }).where(eq(nodes.id, nodeId));
}

export async function findSimilarNodes(
  db: Db, embedding: number[], opts: { limit: number; excludeIds: string[] },
): Promise<Node[]> {
  const vec = JSON.stringify(embedding);
  const conditions = [isNotNull(nodes.embedding)];
  if (opts.excludeIds.length > 0) {
    conditions.push(notInArray(nodes.id, opts.excludeIds));
  }
  return db
    .select()
    .from(nodes)
    .where(and(...conditions))
    .orderBy(sql`${nodes.embedding} <=> ${vec}::vector`)
    .limit(opts.limit);
}

export async function listNodes(db: Db, search?: string): Promise<Node[]> {
  const base = db.select().from(nodes);
  const rows = search
    ? await base.where(ilike(nodes.name, `%${search}%`)).orderBy(asc(nodes.name))
    : await base.orderBy(asc(nodes.name));
  return rows;
}

export async function getNodeWithEdges(
  db: Db, id: string,
): Promise<{ node: Node; edges: EdgeWithNodes[] } | null> {
  const [node] = await db.select().from(nodes).where(eq(nodes.id, id)).limit(1);
  if (!node) return null;

  const src = alias(nodes, "src");
  const tgt = alias(nodes, "tgt");
  const rows = await db
    .select({
      edge: edges,
      sourceName: src.name,
      targetName: tgt.name,
    })
    .from(edges)
    .innerJoin(src, eq(edges.sourceId, src.id))
    .innerJoin(tgt, eq(edges.targetId, tgt.id))
    .where(sql`${edges.sourceId} = ${id} OR ${edges.targetId} = ${id}`)
    .orderBy(desc(edges.createdAt));

  return {
    node,
    edges: rows.map((r) => ({ ...r.edge, sourceName: r.sourceName, targetName: r.targetName })),
  };
}
```
Also add the `alias` import to the top imports:
```ts
import { alias } from "drizzle-orm/pg-core";
```

- [ ] **Step 4: Run graph-repo tests**

Run: `npm test -- graph-repo` → PASS.

- [ ] **Step 5: Write the suggestions-repo failing test**

`src/db/repo/suggestions-repo.test.ts`:
```ts
import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import { createNode } from "./graph-repo";
import { createConnectionSuggestion } from "./suggestions-repo";
import { connectionSuggestions } from "@/db/schema";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  await seedOntology(t.db);
  return t.db;
}

describe("suggestions repository", () => {
  it("creates a pending connection suggestion", async () => {
    const db = await freshDb();
    const a = await createNode(db, { name: "Annapolis", type: "Word", plane: "language" });
    const b = await createNode(db, { name: "-polis", type: "Root", plane: "language" });
    const s = await createConnectionSuggestion(db, {
      newNodeId: a.id, relatedNodeId: b.id, reason: "shared Greek root",
    });
    expect(s.status).toBe("pending");
    expect(await db.select().from(connectionSuggestions)).toHaveLength(1);
  });
});
```

- [ ] **Step 6: Run it fail, then implement `suggestions-repo.ts`**

Run: `npm test -- suggestions-repo` → FAIL.

`src/db/repo/suggestions-repo.ts`:
```ts
import { connectionSuggestions } from "@/db/schema";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;
export type ConnectionSuggestion = typeof connectionSuggestions.$inferSelect;

export async function createConnectionSuggestion(
  db: Db,
  input: { newNodeId: string; relatedNodeId: string; reason: string },
): Promise<ConnectionSuggestion> {
  const [row] = await db.insert(connectionSuggestions).values(input).returning();
  return row;
}
```

Run: `npm test -- suggestions-repo` → PASS.

- [ ] **Step 7: Run full suite and commit**

Run: `npm test` → all pass.

```bash
git add src/db/repo/
git commit -m "feat: repository additions for embeddings, kNN, listing, suggestions"
```

---

### Task 7: Extract service

**Files:**
- Create: `src/pipeline/vocabulary.ts`
- Create: `src/pipeline/extract.ts`
- Create: `src/pipeline/extract.test.ts`

**Interfaces:**
- Consumes: `LlmClient`, `nodeTypes`/`relationTypes` tables.
- Produces:
  - `loadVocabulary(db): Promise<Vocabulary>` — current type + relation names.
  - `extract(deps: { db; llm }, text): Promise<{ entities; relationships }>` — loads vocabulary, calls `llm.extract`.

- [ ] **Step 1: Write the failing test**

`src/pipeline/extract.test.ts`:
```ts
import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import { FakeLlmClient } from "@/llm/fake";
import { extract, loadVocabulary } from "./extract";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  await seedOntology(t.db);
  return t.db;
}

describe("extract service", () => {
  it("loadVocabulary returns seeded type and relation names", async () => {
    const db = await freshDb();
    const vocab = await loadVocabulary(db);
    expect(vocab.nodeTypes).toContain("Place");
    expect(vocab.relations).toContain("contains_root");
  });

  it("extract returns the llm's entities and relationships", async () => {
    const db = await freshDb();
    const llm = new FakeLlmClient({
      extraction: {
        entities: [{ name: "Minneapolis", type: "Place", plane: "world", summary: "", aliases: [] }],
        relationships: [],
      },
    });
    const out = await extract({ db, llm }, "Minneapolis is in Minnesota");
    expect(out.entities[0].name).toBe("Minneapolis");
  });
});
```

- [ ] **Step 2: Run it fail**

Run: `npm test -- pipeline/extract` → FAIL.

- [ ] **Step 3: Implement `vocabulary.ts` and `extract.ts`**

`src/pipeline/vocabulary.ts`:
```ts
import { nodeTypes, relationTypes } from "@/db/schema";
import type { Vocabulary } from "@/llm/types";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export async function loadVocabulary(db: Db): Promise<Vocabulary> {
  const types = await db.select({ name: nodeTypes.name }).from(nodeTypes);
  const rels = await db.select({ name: relationTypes.name }).from(relationTypes);
  return { nodeTypes: types.map((t) => t.name), relations: rels.map((r) => r.name) };
}
```

`src/pipeline/extract.ts`:
```ts
import type { LlmClient, ExtractedEntity, ExtractedRelationship } from "@/llm/types";
import { loadVocabulary } from "./vocabulary";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;
export { loadVocabulary };

export async function extract(
  deps: { db: Db; llm: LlmClient },
  text: string,
): Promise<{ entities: ExtractedEntity[]; relationships: ExtractedRelationship[] }> {
  const vocabulary = await loadVocabulary(deps.db);
  return deps.llm.extract(text, vocabulary);
}
```

- [ ] **Step 4: Run it pass, then commit**

Run: `npm test -- pipeline/extract` → PASS.

```bash
git add src/pipeline/vocabulary.ts src/pipeline/extract.ts src/pipeline/extract.test.ts
git commit -m "feat: extract service with ontology-vocabulary injection"
```

---

### Task 8: Resolve service (conservative resolution)

**Files:**
- Create: `src/pipeline/resolve.ts`
- Create: `src/pipeline/resolve.test.ts`

**Interfaces:**
- Consumes: `EmbeddingClient`, repo (`resolveNodeType`, `resolveRelationType`, `findNodeByNameAndType`, `createNode`, `updateNodeEmbedding`, `findSimilarNodes`, `createEdge`), `ExtractedEntity`/`ExtractedRelationship`.
- Produces:
  - `resolve(deps: { db; embeddings }, extracted, sourceThreadId): Promise<ResolveResult>` where
    `ResolveResult = { created: Node[]; matched: Node[]; suggestedDuplicates: { entity: string; existingNodeId: string }[]; edgeCount: number }`.
  - Constant `DUPLICATE_SIMILARITY_THRESHOLD = 0.9`.

- [ ] **Step 1: Write the failing tests**

`src/pipeline/resolve.test.ts`:
```ts
import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import { FakeEmbeddingClient } from "@/embeddings/fake";
import { createNode, findNodeByName } from "@/db/repo/graph-repo";
import { resolve } from "./resolve";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  await seedOntology(t.db);
  return t.db;
}
const embeddings = new FakeEmbeddingClient();

describe("resolve service", () => {
  it("creates a new node for an unseen entity", async () => {
    const db = await freshDb();
    const res = await resolve({ db, embeddings }, {
      entities: [{ name: "Minneapolis", type: "Place", plane: "world", summary: "", aliases: [] }],
      relationships: [],
    }, null);
    expect(res.created).toHaveLength(1);
    expect(res.matched).toHaveLength(0);
    expect((await findNodeByName(db, "minneapolis"))?.name).toBe("Minneapolis");
  });

  it("matches an existing node of the same name and type", async () => {
    const db = await freshDb();
    await createNode(db, { name: "Paris", type: "Place", plane: "world" });
    const res = await resolve({ db, embeddings }, {
      entities: [{ name: "Paris", type: "Place", plane: "world", summary: "", aliases: [] }],
      relationships: [],
    }, null);
    expect(res.matched).toHaveLength(1);
    expect(res.created).toHaveLength(0);
  });

  it("does NOT merge same name across different types", async () => {
    const db = await freshDb();
    await createNode(db, { name: "Paris", type: "Place", plane: "world" });
    const res = await resolve({ db, embeddings }, {
      entities: [{ name: "Paris", type: "Person", plane: "world", summary: "prince of Troy", aliases: [] }],
      relationships: [],
    }, null);
    expect(res.created).toHaveLength(1); // new Person:Paris, distinct from Place:Paris
  });

  it("creates explicit edges between resolved endpoints", async () => {
    const db = await freshDb();
    const res = await resolve({ db, embeddings }, {
      entities: [
        { name: "Minneapolis", type: "Word", plane: "language", summary: "", aliases: [] },
        { name: "-polis", type: "Root", plane: "language", summary: "", aliases: [] },
      ],
      relationships: [
        { sourceName: "Minneapolis", relation: "contains_root", targetName: "-polis", description: "" },
      ],
    }, null);
    expect(res.created).toHaveLength(2);
    expect(res.edgeCount).toBe(1);
  });

  it("marks nodes self_authored when origin is a note", async () => {
    const db = await freshDb();
    const res = await resolve({ db, embeddings }, {
      entities: [{ name: "My idea", type: "Concept", plane: "world", summary: "", aliases: [] }],
      relationships: [],
    }, null, "self_authored");
    expect(res.created[0].origin).toBe("self_authored");
  });
});
```

- [ ] **Step 2: Run it fail**

Run: `npm test -- pipeline/resolve` → FAIL (5 tests, all failing — module missing).

- [ ] **Step 3: Implement `resolve.ts`**

`src/pipeline/resolve.ts`:
```ts
import type { EmbeddingClient } from "@/embeddings/types";
import type { ExtractedEntity, ExtractedRelationship } from "@/llm/types";
import { resolveNodeType, resolveRelationType } from "@/db/ontology/registry";
import {
  createNode, findNodeByNameAndType, updateNodeEmbedding, findSimilarNodes, createEdge,
  type Node,
} from "@/db/repo/graph-repo";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export const DUPLICATE_SIMILARITY_THRESHOLD = 0.9;

export interface ResolveResult {
  created: Node[];
  matched: Node[];
  suggestedDuplicates: { entity: string; existingNodeId: string }[];
  edgeCount: number;
}

function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

export async function resolve(
  deps: { db: Db; embeddings: EmbeddingClient },
  extracted: { entities: ExtractedEntity[]; relationships: ExtractedRelationship[] },
  sourceThreadId: string | null,
  origin: "looked_up" | "self_authored" = "looked_up",
): Promise<ResolveResult> {
  const { db, embeddings } = deps;
  const created: Node[] = [];
  const matched: Node[] = [];
  const suggestedDuplicates: ResolveResult["suggestedDuplicates"] = [];
  const byName = new Map<string, Node>(); // resolved nodes this run, keyed by lowercased name

  for (const entity of extracted.entities) {
    const { name: typeName } = await resolveNodeType(db, {
      name: entity.type, plane: entity.plane === "language" ? "language" : "world",
    });

    const existing = await findNodeByNameAndType(db, entity.name, typeName);
    if (existing) {
      matched.push(existing);
      byName.set(entity.name.toLowerCase(), existing);
      continue;
    }

    // New node: embed, create, store embedding.
    const [vector] = await embeddings.embed([`${entity.name}. ${entity.summary}`]);

    // Conservative duplicate check: high similarity to a DIFFERENT node → suggest, don't merge.
    const near = await findSimilarNodes(db, vector, { limit: 1, excludeIds: [] });
    if (near.length > 0 && near[0].embedding && cosine(vector, near[0].embedding) >= DUPLICATE_SIMILARITY_THRESHOLD) {
      suggestedDuplicates.push({ entity: entity.name, existingNodeId: near[0].id });
    }

    const node = await createNode(db, {
      name: entity.name,
      type: typeName,
      plane: entity.plane,
      summary: entity.summary,
      aliases: entity.aliases,
      origin,
      sourceThreadId: sourceThreadId ?? undefined,
    });
    await updateNodeEmbedding(db, node.id, vector);
    created.push(node);
    byName.set(entity.name.toLowerCase(), node);
  }

  let edgeCount = 0;
  for (const rel of extracted.relationships) {
    const source = byName.get(rel.sourceName.toLowerCase());
    const target = byName.get(rel.targetName.toLowerCase());
    if (!source || !target) continue; // endpoint not among resolved entities — skip
    const { name: relationName } = await resolveRelationType(db, { name: rel.relation });
    await createEdge(db, {
      sourceId: source.id, targetId: target.id, relation: relationName,
      description: rel.description, kind: "explicit", sourceThreadId: sourceThreadId ?? undefined,
    });
    edgeCount++;
  }

  return { created, matched, suggestedDuplicates, edgeCount };
}
```

- [ ] **Step 4: Run it pass, then commit**

Run: `npm test -- pipeline/resolve` → PASS (5 tests).

```bash
git add src/pipeline/resolve.ts src/pipeline/resolve.test.ts
git commit -m "feat: conservative resolve service (match/create/suggest-duplicate + edges)"
```

---

### Task 9: Connect service (non-obvious connection detection)

**Files:**
- Create: `src/pipeline/connect.ts`
- Create: `src/pipeline/connect.test.ts`

**Interfaces:**
- Consumes: `LlmClient`, `EmbeddingClient` (not needed — new nodes already embedded), repo (`findSimilarNodes`, `createEdge`, `createConnectionSuggestion`, `getNodeWithEdges`), `Node`.
- Produces:
  - `connect(deps: { db; llm }, newNodes: Node[], sourceThreadId): Promise<{ inferredEdgeCount: number; suggestions: { newNodeName: string; relatedNodeName: string; reason: string }[] }>`.
  - Constant `CONNECT_CANDIDATE_LIMIT = 5`.

- [ ] **Step 1: Write the failing tests**

`src/pipeline/connect.test.ts`:
```ts
import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import { FakeLlmClient } from "@/llm/fake";
import { FakeEmbeddingClient } from "@/embeddings/fake";
import { createNode, updateNodeEmbedding, getNodeWithEdges } from "@/db/repo/graph-repo";
import { connectionSuggestions } from "@/db/schema";
import { connect } from "./connect";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  await seedOntology(t.db);
  return t.db;
}
const embeddings = new FakeEmbeddingClient();

async function embeddedNode(db: never, name: string, type: string) {
  const node = await createNode(db, { name, type, plane: "language" });
  const [v] = await embeddings.embed([name]);
  await updateNodeEmbedding(db, node.id, v);
  return node;
}

describe("connect service", () => {
  it("creates an inferred edge and suggestion for a judged-related candidate", async () => {
    const db = await freshDb();
    const existing = await embeddedNode(db as never, "Minneapolis", "Word");
    const fresh = await embeddedNode(db as never, "Annapolis", "Word");
    const llm = new FakeLlmClient({
      judgments: [{ candidateId: existing.id, related: true, relation: "shares_root_with", reason: "both end in -polis" }],
    });

    const res = await connect({ db, llm }, [fresh], null);
    expect(res.inferredEdgeCount).toBe(1);
    expect(res.suggestions).toHaveLength(1);
    expect(await db.select().from(connectionSuggestions)).toHaveLength(1);

    const detail = await getNodeWithEdges(db, fresh.id);
    expect(detail?.edges.some((e) => e.kind === "inferred")).toBe(true);
  });

  it("does nothing when the llm judges no meaningful connection", async () => {
    const db = await freshDb();
    await embeddedNode(db as never, "Paris", "Place");
    const fresh = await embeddedNode(db as never, "London", "Place");
    const llm = new FakeLlmClient({ judgments: [] });

    const res = await connect({ db, llm }, [fresh], null);
    expect(res.inferredEdgeCount).toBe(0);
    expect(res.suggestions).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run it fail**

Run: `npm test -- pipeline/connect` → FAIL.

- [ ] **Step 3: Implement `connect.ts`**

`src/pipeline/connect.ts`:
```ts
import type { LlmClient } from "@/llm/types";
import {
  findSimilarNodes, createEdge, type Node,
} from "@/db/repo/graph-repo";
import { resolveRelationType } from "@/db/ontology/registry";
import { createConnectionSuggestion } from "@/db/repo/suggestions-repo";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export const CONNECT_CANDIDATE_LIMIT = 5;

export async function connect(
  deps: { db: Db; llm: LlmClient },
  newNodes: Node[],
  sourceThreadId: string | null,
): Promise<{ inferredEdgeCount: number; suggestions: { newNodeName: string; relatedNodeName: string; reason: string }[] }> {
  const { db, llm } = deps;
  let inferredEdgeCount = 0;
  const suggestions: { newNodeName: string; relatedNodeName: string; reason: string }[] = [];
  const newIds = newNodes.map((n) => n.id);

  for (const node of newNodes) {
    if (!node.embedding) continue;
    const candidates = await findSimilarNodes(db, node.embedding, {
      limit: CONNECT_CANDIDATE_LIMIT, excludeIds: newIds,
    });
    if (candidates.length === 0) continue;

    const judgments = await llm.judgeConnections(node, candidates);
    const byId = new Map(candidates.map((c) => [c.id, c]));

    for (const j of judgments) {
      if (!j.related) continue;
      const related = byId.get(j.candidateId);
      if (!related) continue;

      const { name: relationName } = await resolveRelationType(db, { name: j.relation });
      await createEdge(db, {
        sourceId: node.id, targetId: related.id, relation: relationName,
        description: j.reason, kind: "inferred", sourceThreadId: sourceThreadId ?? undefined,
      });
      inferredEdgeCount++;

      await createConnectionSuggestion(db, {
        newNodeId: node.id, relatedNodeId: related.id, reason: j.reason,
      });
      suggestions.push({ newNodeName: node.name, relatedNodeName: related.name, reason: j.reason });
    }
  }

  return { inferredEdgeCount, suggestions };
}
```

- [ ] **Step 4: Run it pass, then commit**

Run: `npm test -- pipeline/connect` → PASS (2 tests).

```bash
git add src/pipeline/connect.ts src/pipeline/connect.test.ts
git commit -m "feat: connect service for non-obvious inferred connections"
```

---

### Task 10: Capture orchestration and API route

**Files:**
- Create: `src/pipeline/capture.ts`
- Create: `src/pipeline/capture.test.ts`
- Create: `src/pipeline/deps.ts`
- Create: `src/app/api/capture/route.ts`

**Interfaces:**
- Consumes: `ensureSeeded`, `createThread`, `extract`, `resolve`, `connect`, clients.
- Produces:
  - `runCapture(deps: { db; llm; embeddings }, input: { text; mode: "capture" | "note" }): Promise<CaptureSummary>` where
    `CaptureSummary = { threadId: string; createdCount: number; matchedCount: number; edgeCount: number; connectionCount: number; created: { name; type; plane }[]; connections: { newNodeName; relatedNodeName; reason }[] }`.
  - `getPipelineDeps()` — builds real `{ db, llm, embeddings }` from `env()`.
  - `POST /api/capture` → `{ text, mode }` → `CaptureSummary` JSON.

- [ ] **Step 1: Write the failing orchestration test**

`src/pipeline/capture.test.ts`:
```ts
import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { FakeLlmClient } from "@/llm/fake";
import { FakeEmbeddingClient } from "@/embeddings/fake";
import { threads } from "@/db/schema";
import { runCapture } from "./capture";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

describe("runCapture", () => {
  it("seeds, extracts, resolves, connects, and summarizes — from an empty db", async () => {
    const t = await createTestDb();
    close = t.close;
    const db = t.db;
    // NOTE: no seedOntology here — runCapture must ensureSeeded itself.

    const llm = new FakeLlmClient({
      extraction: {
        entities: [
          { name: "Minneapolis", type: "Word", plane: "language", summary: "", aliases: [] },
          { name: "-polis", type: "Root", plane: "language", summary: "Greek: city", aliases: [] },
        ],
        relationships: [
          { sourceName: "Minneapolis", relation: "contains_root", targetName: "-polis", description: "" },
        ],
      },
      judgments: [],
    });
    const embeddings = new FakeEmbeddingClient();

    const summary = await runCapture({ db, llm, embeddings }, { text: "what does minneapolis mean", mode: "capture" });

    expect(summary.createdCount).toBe(2);
    expect(summary.edgeCount).toBe(1);
    expect(summary.created.map((c) => c.name)).toContain("-polis");
    const [thread] = await db.select().from(threads);
    expect(thread.kind).toBe("capture");
  });

  it("records a note thread with self_authored origin nodes", async () => {
    const t = await createTestDb();
    close = t.close;
    const db = t.db;
    const llm = new FakeLlmClient({
      extraction: { entities: [{ name: "My idea", type: "Concept", plane: "world", summary: "", aliases: [] }], relationships: [] },
    });
    const summary = await runCapture({ db, llm, embeddings: new FakeEmbeddingClient() }, { text: "a thought", mode: "note" });
    const [thread] = await db.select().from(threads);
    expect(thread.kind).toBe("note");
    expect(summary.createdCount).toBe(1);
  });
});
```

- [ ] **Step 2: Run it fail**

Run: `npm test -- pipeline/capture` → FAIL.

- [ ] **Step 3: Implement `capture.ts`**

`src/pipeline/capture.ts`:
```ts
import type { LlmClient } from "@/llm/types";
import type { EmbeddingClient } from "@/embeddings/types";
import { ensureSeeded } from "@/db/ontology/ensure-seeded";
import { createThread } from "@/db/repo/graph-repo";
import { extract } from "./extract";
import { resolve } from "./resolve";
import { connect } from "./connect";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export interface CaptureSummary {
  threadId: string;
  createdCount: number;
  matchedCount: number;
  edgeCount: number;
  connectionCount: number;
  created: { name: string; type: string; plane: string }[];
  connections: { newNodeName: string; relatedNodeName: string; reason: string }[];
}

export async function runCapture(
  deps: { db: Db; llm: LlmClient; embeddings: EmbeddingClient },
  input: { text: string; mode: "capture" | "note" },
): Promise<CaptureSummary> {
  const { db, llm, embeddings } = deps;
  await ensureSeeded(db);

  const thread = await createThread(db, { kind: input.mode });
  const extracted = await extract({ db, llm }, input.text);

  // Notes are the user's own thoughts → self_authored origin.
  const origin = input.mode === "note" ? "self_authored" : "looked_up";
  const resolved = await resolve({ db, embeddings }, extracted, thread.id, origin);
  const connected = await connect({ db, llm }, resolved.created, thread.id);

  return {
    threadId: thread.id,
    createdCount: resolved.created.length,
    matchedCount: resolved.matched.length,
    edgeCount: resolved.edgeCount,
    connectionCount: connected.inferredEdgeCount,
    created: resolved.created.map((n) => ({ name: n.name, type: n.type, plane: n.plane })),
    connections: connected.suggestions,
  };
}
```

(`resolve` already accepts the `origin` parameter — added in Task 8 — so no
change to `resolve.ts` is needed here.)

- [ ] **Step 4: Run the orchestration tests**

Run: `npm test -- pipeline/capture` → PASS (2 tests).

- [ ] **Step 5: Implement the deps factory and route**

`src/pipeline/deps.ts`:
```ts
import { getDb } from "@/db/client";
import { env } from "@/config/env";
import { AnthropicLlmClient } from "@/llm/anthropic";
import { VoyageEmbeddingClient } from "@/embeddings/voyage";

export function getPipelineDeps() {
  const cfg = env();
  return {
    db: getDb(),
    llm: new AnthropicLlmClient({ apiKey: cfg.anthropicApiKey, model: cfg.llmModel }),
    embeddings: new VoyageEmbeddingClient({ apiKey: cfg.voyageApiKey, model: cfg.embeddingModel }),
  };
}
```

`src/app/api/capture/route.ts`:
```ts
import { NextResponse } from "next/server";
import { runCapture } from "@/pipeline/capture";
import { getPipelineDeps } from "@/pipeline/deps";

export async function POST(req: Request) {
  const body = (await req.json()) as { text?: string; mode?: "capture" | "note" };
  const text = body.text?.trim();
  if (!text) {
    return NextResponse.json({ error: "text is required" }, { status: 400 });
  }
  const mode = body.mode === "note" ? "note" : "capture";
  const summary = await runCapture(getPipelineDeps(), { text, mode });
  return NextResponse.json(summary);
}
```

- [ ] **Step 6: Verify build, run full suite, commit**

Run: `npm run build` → compiles (route + pipeline).
Run: `npm test` → all pass.

```bash
git add src/pipeline/ src/app/api/capture/
git commit -m "feat: capture orchestration, deps factory, and /api/capture route"
```

---

### Task 11: Capture UI and results view

**Files:**
- Modify: `src/app/(app)/page.tsx` (Ask surface — replace placeholder)
- Create: `src/components/CaptureBox.tsx`
- Create: `src/components/CaptureResults.tsx`
- Modify: `src/app/globals.css` (capture styles)

**Interfaces:**
- Consumes: `POST /api/capture` returning `CaptureSummary`.
- Produces: an interactive capture surface. No new server interfaces.

- [ ] **Step 1: Build the results component**

`src/components/CaptureResults.tsx`:
```tsx
interface Summary {
  createdCount: number;
  matchedCount: number;
  edgeCount: number;
  connectionCount: number;
  created: { name: string; type: string; plane: string }[];
  connections: { newNodeName: string; relatedNodeName: string; reason: string }[];
}

export function CaptureResults({ summary }: { summary: Summary }) {
  return (
    <div className="results">
      <p className="results-line">
        Added <strong>{summary.createdCount}</strong> new · matched{" "}
        <strong>{summary.matchedCount}</strong> · <strong>{summary.edgeCount}</strong> relationships ·{" "}
        <strong>{summary.connectionCount}</strong> connections flagged
      </p>
      <div className="chips">
        {summary.created.map((n) => (
          <span key={n.name} className={`chip plane-${n.plane}`}>{n.name} · {n.type}</span>
        ))}
      </div>
      {summary.connections.length > 0 && (
        <ul className="connections">
          {summary.connections.map((c, i) => (
            <li key={i}>💡 {c.newNodeName} ↔ {c.relatedNodeName} — {c.reason}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Build the capture box**

`src/components/CaptureBox.tsx`:
```tsx
"use client";
import { useState } from "react";
import { CaptureResults } from "./CaptureResults";

type Mode = "capture" | "note";

export function CaptureBox() {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<Mode>("capture");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<Parameters<typeof CaptureResults>[0]["summary"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!text.trim()) return;
    setBusy(true); setError(null); setSummary(null);
    try {
      const res = await fetch("/api/capture", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, mode }),
      });
      if (!res.ok) throw new Error(`Capture failed (${res.status})`);
      setSummary(await res.json());
      setText("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="capture">
      <div className="mode-toggle">
        <button className={mode === "capture" ? "on" : ""} onClick={() => setMode("capture")}>Capture</button>
        <button className={mode === "note" ? "on" : ""} onClick={() => setMode("note")}>Note</button>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={mode === "capture" ? "Paste what you learned…" : "Write your own thought…"}
        rows={4}
        disabled={busy}
      />
      <button className="submit" onClick={submit} disabled={busy || !text.trim()}>
        {busy ? "Thinking…" : "Add to graph"}
      </button>
      {error && <p className="error">{error}</p>}
      {summary && <CaptureResults summary={summary} />}
    </section>
  );
}
```

- [ ] **Step 3: Wire it into the Ask page**

`src/app/(app)/page.tsx`:
```tsx
import { CaptureBox } from "@/components/CaptureBox";

export default function AskPage() {
  return (
    <section>
      <h1>Ask</h1>
      <p className="subtle">Paste something you learned, or jot a thought. It becomes part of your graph.</p>
      <CaptureBox />
    </section>
  );
}
```

- [ ] **Step 4: Add styles**

Append to `src/app/globals.css`:
```css
.capture { display: flex; flex-direction: column; gap: 8px; max-width: 640px; }
.mode-toggle { display: flex; gap: 4px; }
.mode-toggle button { padding: 6px 12px; border-radius: 8px; border: 1px solid rgba(128,128,128,0.3); background: transparent; color: inherit; cursor: pointer; }
.mode-toggle button.on { background: rgba(128,128,128,0.2); font-weight: 600; }
.capture textarea { width: 100%; padding: 10px; border-radius: 8px; border: 1px solid rgba(128,128,128,0.3); font: inherit; background: Canvas; color: inherit; }
.capture .submit { align-self: flex-start; padding: 8px 16px; border-radius: 8px; border: none; background: #4f46e5; color: white; cursor: pointer; }
.capture .submit:disabled { opacity: 0.6; cursor: default; }
.results { margin-top: 12px; padding: 12px; border-radius: 8px; background: rgba(128,128,128,0.08); }
.results .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.chip { padding: 3px 8px; border-radius: 999px; font-size: 13px; background: rgba(128,128,128,0.15); }
.chip.plane-language { background: rgba(79,70,229,0.18); }
.connections { margin: 8px 0 0; padding-left: 18px; }
.error { color: crimson; }
.subtle { opacity: 0.7; }
```

- [ ] **Step 5: Verify build and commit**

Run: `npm run build` → compiles.
Run: `npm test` → all pass (no test regressions).

```bash
git add src/app/(app)/page.tsx src/components/CaptureBox.tsx src/components/CaptureResults.tsx src/app/globals.css
git commit -m "feat: capture box and results view on the Ask surface"
```

---

### Task 12: Nodes list and detail view

**Files:**
- Create: `src/app/api/nodes/route.ts` (GET list)
- Create: `src/app/api/nodes/[id]/route.ts` (GET detail)
- Modify: `src/app/(app)/graph/page.tsx` → a temporary nodes list (until Plan 4's viz)
- Create: `src/components/NodesList.tsx`

**Interfaces:**
- Consumes: `listNodes`, `getNodeWithEdges`.
- Produces:
  - `GET /api/nodes?search=` → `Node[]` (subset fields).
  - `GET /api/nodes/[id]` → `{ node, edges }` or 404.
  - The Graph tab shows a searchable node list + inline detail (interim, replaced by Plan 4).

- [ ] **Step 1: Implement the list API**

`src/app/api/nodes/route.ts`:
```ts
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { listNodes } from "@/db/repo/graph-repo";

export async function GET(req: Request) {
  const search = new URL(req.url).searchParams.get("search") ?? undefined;
  const nodes = await listNodes(getDb(), search);
  return NextResponse.json(
    nodes.map((n) => ({ id: n.id, name: n.name, type: n.type, plane: n.plane })),
  );
}
```

- [ ] **Step 2: Implement the detail API**

`src/app/api/nodes/[id]/route.ts`:
```ts
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { getNodeWithEdges } from "@/db/repo/graph-repo";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getNodeWithEdges(getDb(), id);
  if (!detail) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({
    node: {
      id: detail.node.id, name: detail.node.name, type: detail.node.type,
      plane: detail.node.plane, summary: detail.node.summary,
    },
    edges: detail.edges.map((e) => ({
      relation: e.relation, kind: e.kind, description: e.description,
      sourceName: e.sourceName, targetName: e.targetName,
    })),
  });
}
```

- [ ] **Step 3: Build the NodesList component**

`src/components/NodesList.tsx`:
```tsx
"use client";
import { useEffect, useState } from "react";

interface NodeRow { id: string; name: string; type: string; plane: string; }
interface Detail {
  node: { name: string; type: string; plane: string; summary: string };
  edges: { relation: string; kind: string; description: string; sourceName: string; targetName: string }[];
}

export function NodesList() {
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<NodeRow[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);

  useEffect(() => {
    const url = search ? `/api/nodes?search=${encodeURIComponent(search)}` : "/api/nodes";
    fetch(url).then((r) => r.json()).then(setRows).catch(() => setRows([]));
  }, [search]);

  async function open(id: string) {
    const res = await fetch(`/api/nodes/${id}`);
    setDetail(res.ok ? await res.json() : null);
  }

  return (
    <div className="nodes">
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search nodes…"
        className="node-search"
      />
      <ul className="node-rows">
        {rows.map((n) => (
          <li key={n.id}>
            <button onClick={() => open(n.id)} className={`chip plane-${n.plane}`}>
              {n.name} · {n.type}
            </button>
          </li>
        ))}
      </ul>
      {detail && (
        <div className="node-detail">
          <h3>{detail.node.name} <span className="subtle">· {detail.node.type} · {detail.node.plane}</span></h3>
          {detail.node.summary && <p>{detail.node.summary}</p>}
          <ul>
            {detail.edges.map((e, i) => (
              <li key={i}>
                {e.sourceName} —<em>{e.relation}</em>→ {e.targetName}
                {e.kind === "inferred" && <span className="badge"> inferred</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Put the list on the Graph tab (interim) and style**

`src/app/(app)/graph/page.tsx`:
```tsx
import { NodesList } from "@/components/NodesList";

export default function GraphPage() {
  return (
    <section>
      <h1>Graph</h1>
      <p className="subtle">A list for now — the visual graph arrives in Plan 4.</p>
      <NodesList />
    </section>
  );
}
```

Append to `src/app/globals.css`:
```css
.nodes { display: flex; flex-direction: column; gap: 10px; max-width: 640px; }
.node-search { padding: 8px; border-radius: 8px; border: 1px solid rgba(128,128,128,0.3); font: inherit; background: Canvas; color: inherit; }
.node-rows { list-style: none; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.node-rows button { cursor: pointer; border: none; }
.node-detail { padding: 12px; border-radius: 8px; background: rgba(128,128,128,0.08); }
.badge { font-size: 11px; padding: 1px 6px; border-radius: 999px; background: rgba(79,70,229,0.25); margin-left: 6px; }
```

- [ ] **Step 5: Verify build, run full suite, commit**

Run: `npm run build` → compiles (both API routes + pages).
Run: `npm test` → all pass.

```bash
git add src/app/api/nodes/ src/app/(app)/graph/page.tsx src/components/NodesList.tsx src/app/globals.css
git commit -m "feat: nodes list and detail view (interim Graph tab)"
```

---

## Plan Complete

At the end of this plan: you paste text or write a note on the Ask surface, and
the pipeline extracts entities + relationships, conservatively resolves them into
the graph, embeds new nodes, and detects non-obvious connections — showing a
results summary and a browsable, searchable nodes list with detail. Every stage
is unit-tested offline with injected fakes; external APIs are exercised only
through mocked HTTP. **Plan 3** adds the streaming Q&A chat on top of this exact
pipeline. **Plan 4** adds the force-directed graph visualization, the connections
inbox with live nudges, contradiction detection, and JSON export.
