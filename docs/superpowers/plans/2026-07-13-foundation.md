# Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up a deployable, single-user, authenticated Next.js app backed by a Postgres knowledge-graph schema with a tested repository and ontology layer, plus an app shell (Ask / Graph / Connections tabs).

**Architecture:** Next.js App Router (TypeScript) is both front end and API. Data lives in Postgres accessed through Drizzle ORM; a thin repository layer wraps all queries so business logic never touches SQL directly. A seeded, extensible ontology (node-type + relation registries) governs allowed types. Auth is a single shared password exchanged for a signed JWT session cookie enforced by middleware. Tests run against in-memory Postgres (PGlite) so no external database is needed for the suite.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Drizzle ORM, `@neondatabase/serverless` (prod) / `@electric-sql/pglite` (tests), `jose` (JWT), Vitest, Zod. Deploy target: Vercel + Neon.

## Global Constraints

- **Language:** TypeScript, `strict: true`. No `any` in committed code.
- **Single user:** exactly one credential (`APP_PASSWORD`); no user table, no signup.
- **All DB access goes through the repository layer** (`src/db/repo/*`). No raw Drizzle calls in routes/components.
- **Ontology is reuse-first:** extraction (later plans) must reuse existing types; new types are tracked, never silently duplicated. This plan builds the registry + reuse helper it depends on.
- **Node planes:** `world` | `language` (extensible via a string column, validated against a constant set).
- **Embeddings are NOT in this plan.** The `embedding` column and pgvector arrive in Plan 2. Keep the schema free of vector columns here.
- **Test DB:** PGlite in-memory. Never require a live Postgres to run `npm test`.
- **Frequent commits:** one commit per task minimum, at each "Commit" step.

---

### Task 1: Project scaffold & tooling

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `.gitignore`, `.env.example`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`

**Interfaces:**
- Consumes: nothing (first task).
- Produces: a runnable Next.js app; `npm test`, `npm run dev`, `npm run build` scripts; path alias `@/*` → `src/*`.

- [ ] **Step 1: Initialize package and install dependencies**

Run:
```bash
cd /Users/jiayi/learning-app
npm init -y
npm install next@15 react@19 react-dom@19 drizzle-orm zod jose
npm install -D typescript @types/node @types/react @types/react-dom \
  drizzle-kit vitest @electric-sql/pglite @vitejs/plugin-react
```

- [ ] **Step 2: Write `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "ES2022"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "jsx": "preserve",
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3: Write config files**

`next.config.ts`:
```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {};

export default nextConfig;
```

`vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    globals: true,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
});
```

`.gitignore`:
```
node_modules
.next
.env
.env.local
*.tsbuildinfo
next-env.d.ts
drizzle
```

`.env.example`:
```
DATABASE_URL=postgresql://user:pass@host/db
APP_PASSWORD=change-me
AUTH_SECRET=generate-a-long-random-string
```

- [ ] **Step 4: Add scripts to `package.json`**

Merge into `package.json`:
```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "test": "vitest run",
    "test:watch": "vitest",
    "db:generate": "drizzle-kit generate",
    "db:migrate": "drizzle-kit migrate"
  }
}
```

- [ ] **Step 5: Write minimal app shell files**

`src/app/globals.css`:
```css
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; }
```

`src/app/layout.tsx`:
```tsx
import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "Knowledge Graph" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

`src/app/page.tsx`:
```tsx
export default function Home() {
  return <main>Knowledge Graph</main>;
}
```

- [ ] **Step 6: Verify build and test runner work**

Run: `npm run build`
Expected: build completes with no type errors, generating `.next/`.

Run: `npm test`
Expected: Vitest runs and reports "No test files found" (exit 0) — the runner is wired up.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "chore: scaffold Next.js app with TypeScript, Vitest, scripts"
```

---

### Task 2: Typed environment config

**Files:**
- Create: `src/config/env.ts`, `src/config/env.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `loadEnv(source: Record<string, string | undefined>): Env` returning `{ databaseUrl: string; appPassword: string; authSecret: string }`; throws `Error` listing every missing/invalid key. A lazily-initialized `env` export for app code.

- [ ] **Step 1: Write the failing test**

`src/config/env.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { loadEnv } from "./env";

describe("loadEnv", () => {
  it("returns parsed config when all vars present", () => {
    const env = loadEnv({
      DATABASE_URL: "postgresql://u:p@h/db",
      APP_PASSWORD: "secret",
      AUTH_SECRET: "x".repeat(32),
    });
    expect(env).toEqual({
      databaseUrl: "postgresql://u:p@h/db",
      appPassword: "secret",
      authSecret: "x".repeat(32),
    });
  });

  it("throws listing all missing keys", () => {
    expect(() => loadEnv({})).toThrowError(/DATABASE_URL.*APP_PASSWORD.*AUTH_SECRET/s);
  });

  it("rejects an AUTH_SECRET shorter than 32 chars", () => {
    expect(() =>
      loadEnv({ DATABASE_URL: "x", APP_PASSWORD: "y", AUTH_SECRET: "short" }),
    ).toThrowError(/AUTH_SECRET/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- env`
Expected: FAIL — cannot find module `./env`.

- [ ] **Step 3: Write minimal implementation**

`src/config/env.ts`:
```ts
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_PASSWORD: z.string().min(1),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
});

export interface Env {
  databaseUrl: string;
  appPassword: string;
  authSecret: string;
}

export function loadEnv(source: Record<string, string | undefined>): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment: ${issues}`);
  }
  return {
    databaseUrl: parsed.data.DATABASE_URL,
    appPassword: parsed.data.APP_PASSWORD,
    authSecret: parsed.data.AUTH_SECRET,
  };
}

let cached: Env | null = null;
export function env(): Env {
  if (!cached) cached = loadEnv(process.env);
  return cached;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- env`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/config/
git commit -m "feat: typed environment config with validation"
```

---

### Task 3: Database schema & Drizzle setup

**Files:**
- Create: `src/db/schema.ts`, `drizzle.config.ts`
- Create: `src/db/client.ts`

**Interfaces:**
- Consumes: `env()` from Task 2.
- Produces: Drizzle tables `nodeTypes`, `relationTypes`, `nodes`, `edges`, `threads`, `messages`, `connectionSuggestions`; a `getDb()` accessor returning a Drizzle instance over Neon in production. Exported column enums/consts: `PLANES = ["world","language"]`, `EDGE_KINDS = ["explicit","inferred"]`, `NODE_ORIGINS = ["looked_up","self_authored"]`, `SUGGESTION_STATUSES = ["pending","explored","dismissed"]`, `THREAD_KINDS = ["qa","capture","note"]`, `MESSAGE_ROLES = ["user","assistant"]`.

- [ ] **Step 1: Write the schema**

`src/db/schema.ts`:
```ts
import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  index,
} from "drizzle-orm/pg-core";

export const PLANES = ["world", "language"] as const;
export const EDGE_KINDS = ["explicit", "inferred"] as const;
export const NODE_ORIGINS = ["looked_up", "self_authored"] as const;
export const SUGGESTION_STATUSES = ["pending", "explored", "dismissed"] as const;
export const THREAD_KINDS = ["qa", "capture", "note"] as const;
export const MESSAGE_ROLES = ["user", "assistant"] as const;

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// Ontology registries -------------------------------------------------------
export const nodeTypes = pgTable("node_types", {
  name: text("name").primaryKey(), // e.g. "Place", "Root"
  plane: text("plane").notNull(), // one of PLANES
  description: text("description").notNull().default(""),
  createdAt: createdAt(),
});

export const relationTypes = pgTable("relation_types", {
  name: text("name").primaryKey(), // e.g. "contains_root"
  description: text("description").notNull().default(""),
  createdAt: createdAt(),
});

// Learning moments ----------------------------------------------------------
export const threads = pgTable("threads", {
  id: id(),
  kind: text("kind").notNull(), // one of THREAD_KINDS
  title: text("title").notNull().default(""),
  createdAt: createdAt(),
});

export const messages = pgTable(
  "messages",
  {
    id: id(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => threads.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // one of MESSAGE_ROLES
    content: text("content").notNull(),
    createdAt: createdAt(),
  },
  (t) => ({ byThread: index("messages_thread_idx").on(t.threadId) }),
);

// Graph ---------------------------------------------------------------------
export const nodes = pgTable(
  "nodes",
  {
    id: id(),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    type: text("type")
      .notNull()
      .references(() => nodeTypes.name),
    plane: text("plane").notNull(), // one of PLANES
    summary: text("summary").notNull().default(""),
    aliases: jsonb("aliases").notNull().default(sql`'[]'::jsonb`),
    origin: text("origin").notNull().default("looked_up"), // NODE_ORIGINS
    sourceThreadId: uuid("source_thread_id").references(() => threads.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => ({
    byNormalized: index("nodes_normalized_idx").on(t.normalizedName),
    byType: index("nodes_type_idx").on(t.type),
  }),
);

export const edges = pgTable(
  "edges",
  {
    id: id(),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => nodes.id, { onDelete: "cascade" }),
    targetId: uuid("target_id")
      .notNull()
      .references(() => nodes.id, { onDelete: "cascade" }),
    relation: text("relation")
      .notNull()
      .references(() => relationTypes.name),
    description: text("description").notNull().default(""),
    kind: text("kind").notNull().default("explicit"), // EDGE_KINDS
    sourceThreadId: uuid("source_thread_id").references(() => threads.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => ({
    bySource: index("edges_source_idx").on(t.sourceId),
    byTarget: index("edges_target_idx").on(t.targetId),
  }),
);

export const connectionSuggestions = pgTable("connection_suggestions", {
  id: id(),
  newNodeId: uuid("new_node_id")
    .notNull()
    .references(() => nodes.id, { onDelete: "cascade" }),
  relatedNodeId: uuid("related_node_id")
    .notNull()
    .references(() => nodes.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("pending"), // SUGGESTION_STATUSES
  createdAt: createdAt(),
});
```

- [ ] **Step 2: Write the Drizzle kit config**

`drizzle.config.ts`:
```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
```

- [ ] **Step 3: Write the production client**

`src/db/client.ts`:
```ts
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { env } from "@/config/env";
import * as schema from "./schema";

let db: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb() {
  if (!db) {
    const client = neon(env().databaseUrl);
    db = drizzle(client, { schema });
  }
  return db;
}

export type Database = ReturnType<typeof getDb>;
```

- [ ] **Step 4: Install the Neon driver**

Run: `npm install @neondatabase/serverless`

- [ ] **Step 5: Generate the migration**

Run: `npx drizzle-kit generate`
Expected: a SQL migration file appears under `drizzle/` creating all seven tables. Open it and confirm it contains `CREATE TABLE "nodes"` and the foreign keys.

- [ ] **Step 6: Type-check**

Run: `npm run build`
Expected: no type errors.

- [ ] **Step 7: Commit**

```bash
git add src/db/ drizzle.config.ts drizzle/
git commit -m "feat: knowledge-graph database schema and Drizzle client"
```

---

### Task 4: Test database harness (PGlite)

**Files:**
- Create: `src/db/testing/test-db.ts`
- Create: `src/db/testing/test-db.test.ts`

**Interfaces:**
- Consumes: `schema` from Task 3.
- Produces: `createTestDb(): Promise<{ db: PgliteDatabase<typeof schema>; close: () => Promise<void> }>` — an in-memory Drizzle instance with all tables created via `pushSchema`. Type alias `TestDb = Awaited<ReturnType<typeof createTestDb>>["db"]`.

- [ ] **Step 1: Write the failing test**

`src/db/testing/test-db.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { createTestDb } from "./test-db";
import { nodeTypes } from "@/db/schema";

describe("createTestDb", () => {
  it("provides an isolated db with tables created", async () => {
    const { db, close } = await createTestDb();
    await db.insert(nodeTypes).values({ name: "Place", plane: "world" });
    const rows = await db.select().from(nodeTypes);
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe("Place");
    await close();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- test-db`
Expected: FAIL — cannot find module `./test-db`.

- [ ] **Step 3: Write the harness**

`src/db/testing/test-db.ts`:
```ts
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { pushSchema } from "drizzle-kit/api";
import * as schema from "@/db/schema";

export async function createTestDb() {
  const client = new PGlite();
  const db = drizzle(client, { schema });

  // Apply the schema to the fresh in-memory database.
  const { apply } = await pushSchema(schema, db as never);
  await apply();

  return {
    db,
    close: async () => {
      await client.close();
    },
  };
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>["db"];
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- test-db`
Expected: PASS.

If `pushSchema` from `drizzle-kit/api` fails to apply, fall back to reading the generated SQL: replace the push block with reading `drizzle/*.sql`, splitting on `--> statement-breakpoint`, and running each via `client.exec(stmt)`. Re-run the test until PASS.

- [ ] **Step 5: Commit**

```bash
git add src/db/testing/
git commit -m "test: in-memory PGlite database harness"
```

---

### Task 5: Ontology registry — seed & reuse-first resolution

**Files:**
- Create: `src/db/ontology/seed.ts`
- Create: `src/db/ontology/registry.ts`
- Create: `src/db/ontology/registry.test.ts`

**Interfaces:**
- Consumes: `schema` (Task 3), `TestDb` (Task 4).
- Produces:
  - `SEED_NODE_TYPES: { name: string; plane: "world" | "language"; description: string }[]` and `SEED_RELATION_TYPES: { name: string; description: string }[]`.
  - `seedOntology(db): Promise<void>` — idempotent insert of seed rows (`onConflictDoNothing`).
  - `resolveNodeType(db, { name, plane, description }): Promise<{ name: string; created: boolean }>` — returns the existing type if a case-insensitive name match exists, otherwise inserts and returns `created: true`.
  - `resolveRelationType(db, { name, description }): Promise<{ name: string; created: boolean }>` — same reuse-first behavior for relations.

- [ ] **Step 1: Write the seed data**

`src/db/ontology/seed.ts`:
```ts
export const SEED_NODE_TYPES = [
  { name: "Place", plane: "world", description: "A location or region." },
  { name: "Person", plane: "world", description: "A human individual." },
  { name: "Organization", plane: "world", description: "A group or institution." },
  { name: "Event", plane: "world", description: "Something that happened." },
  { name: "Object", plane: "world", description: "A physical or abstract thing." },
  { name: "Concept", plane: "world", description: "An idea or abstraction." },
  { name: "Word", plane: "language", description: "A lexical term." },
  { name: "Root", plane: "language", description: "A morpheme or word root." },
  { name: "Language", plane: "language", description: "A human language." },
] as const;

export const SEED_RELATION_TYPES = [
  { name: "has_name", description: "Referent to its lexical name." },
  { name: "contains_root", description: "A word contains a root/morpheme." },
  { name: "located_in", description: "A place is within another place." },
  { name: "derived_from", description: "Etymological or causal derivation." },
  { name: "part_of", description: "Component or membership relationship." },
];
```

- [ ] **Step 2: Write the failing test**

`src/db/ontology/registry.test.ts`:
```ts
import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { nodeTypes, relationTypes } from "@/db/schema";
import { seedOntology, resolveNodeType, resolveRelationType } from "./registry";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  return t.db;
}

describe("ontology registry", () => {
  it("seeds node and relation types idempotently", async () => {
    const db = await freshDb();
    await seedOntology(db);
    await seedOntology(db); // second call must not duplicate
    const types = await db.select().from(nodeTypes);
    const rels = await db.select().from(relationTypes);
    expect(types).toHaveLength(9);
    expect(rels).toHaveLength(5);
  });

  it("reuses an existing type on case-insensitive match", async () => {
    const db = await freshDb();
    await seedOntology(db);
    const r = await resolveNodeType(db, { name: "place", plane: "world", description: "" });
    expect(r).toEqual({ name: "Place", created: false });
  });

  it("creates and tracks a genuinely new type", async () => {
    const db = await freshDb();
    await seedOntology(db);
    const r = await resolveNodeType(db, { name: "Deity", plane: "world", description: "A god." });
    expect(r.created).toBe(true);
    expect(r.name).toBe("Deity");
    const rows = await db.select().from(nodeTypes);
    expect(rows).toHaveLength(10);
  });

  it("reuses relations case-insensitively and creates new ones", async () => {
    const db = await freshDb();
    await seedOntology(db);
    expect(await resolveRelationType(db, { name: "CONTAINS_ROOT", description: "" }))
      .toEqual({ name: "contains_root", created: false });
    const made = await resolveRelationType(db, { name: "rivals", description: "Competes with." });
    expect(made).toEqual({ name: "rivals", created: true });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- registry`
Expected: FAIL — cannot find module `./registry`.

- [ ] **Step 4: Write the implementation**

`src/db/ontology/registry.ts`:
```ts
import { sql } from "drizzle-orm";
import { nodeTypes, relationTypes } from "@/db/schema";
import { SEED_NODE_TYPES, SEED_RELATION_TYPES } from "./seed";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export async function seedOntology(db: Db): Promise<void> {
  await db.insert(nodeTypes).values([...SEED_NODE_TYPES]).onConflictDoNothing();
  await db.insert(relationTypes).values([...SEED_RELATION_TYPES]).onConflictDoNothing();
}

export async function resolveNodeType(
  db: Db,
  input: { name: string; plane: "world" | "language"; description?: string },
): Promise<{ name: string; created: boolean }> {
  const existing = await db
    .select({ name: nodeTypes.name })
    .from(nodeTypes)
    .where(sql`lower(${nodeTypes.name}) = lower(${input.name})`)
    .limit(1);
  if (existing.length > 0) return { name: existing[0].name, created: false };

  await db.insert(nodeTypes).values({
    name: input.name,
    plane: input.plane,
    description: input.description ?? "",
  });
  return { name: input.name, created: true };
}

export async function resolveRelationType(
  db: Db,
  input: { name: string; description?: string },
): Promise<{ name: string; created: boolean }> {
  const existing = await db
    .select({ name: relationTypes.name })
    .from(relationTypes)
    .where(sql`lower(${relationTypes.name}) = lower(${input.name})`)
    .limit(1);
  if (existing.length > 0) return { name: existing[0].name, created: false };

  await db.insert(relationTypes).values({
    name: input.name,
    description: input.description ?? "",
  });
  return { name: input.name, created: true };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- registry`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add src/db/ontology/
git commit -m "feat: seeded, reuse-first ontology registry"
```

---

### Task 6: Repository layer — nodes, edges, threads

**Files:**
- Create: `src/db/repo/normalize.ts`
- Create: `src/db/repo/normalize.test.ts`
- Create: `src/db/repo/graph-repo.ts`
- Create: `src/db/repo/graph-repo.test.ts`

**Interfaces:**
- Consumes: `schema` (Task 3), `TestDb` (Task 4), `seedOntology` (Task 5).
- Produces:
  - `normalizeName(raw: string): string` — lowercase, trim, collapse internal whitespace, strip surrounding quotes.
  - `createThread(db, { kind, title? }): Promise<Thread>`
  - `addMessage(db, { threadId, role, content }): Promise<Message>`
  - `createNode(db, { name, type, plane, summary?, aliases?, origin?, sourceThreadId? }): Promise<Node>` — sets `normalizedName` via `normalizeName`.
  - `findNodeByName(db, name: string): Promise<Node | null>` — matches on `normalizedName` OR any alias (normalized).
  - `createEdge(db, { sourceId, targetId, relation, description?, kind?, sourceThreadId? }): Promise<Edge>`
  - Types `Node`, `Edge`, `Thread`, `Message` inferred from the schema via `$inferSelect`.

- [ ] **Step 1: Write the failing normalize test**

`src/db/repo/normalize.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { normalizeName } from "./normalize";

describe("normalizeName", () => {
  it("lowercases and trims", () => {
    expect(normalizeName("  Minneapolis  ")).toBe("minneapolis");
  });
  it("collapses internal whitespace", () => {
    expect(normalizeName("New   York")).toBe("new york");
  });
  it("strips surrounding quotes", () => {
    expect(normalizeName('"-polis"')).toBe("-polis");
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test -- normalize`
Expected: FAIL — cannot find module `./normalize`.

- [ ] **Step 3: Implement `normalize.ts`**

`src/db/repo/normalize.ts`:
```ts
export function normalizeName(raw: string): string {
  return raw
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
```

- [ ] **Step 4: Run it and watch it pass**

Run: `npm test -- normalize`
Expected: PASS (3 tests).

- [ ] **Step 5: Write the failing graph-repo test**

`src/db/repo/graph-repo.test.ts`:
```ts
import { describe, it, expect, afterEach } from "vitest";
import { createTestDb } from "@/db/testing/test-db";
import { seedOntology } from "@/db/ontology/registry";
import {
  createThread, addMessage, createNode, findNodeByName, createEdge,
} from "./graph-repo";

let close: (() => Promise<void>) | null = null;
afterEach(async () => { if (close) await close(); close = null; });

async function freshDb() {
  const t = await createTestDb();
  close = t.close;
  await seedOntology(t.db);
  return t.db;
}

describe("graph repository", () => {
  it("creates a thread with messages", async () => {
    const db = await freshDb();
    const thread = await createThread(db, { kind: "qa", title: "apolis" });
    const msg = await addMessage(db, { threadId: thread.id, role: "user", content: "what is -polis?" });
    expect(thread.kind).toBe("qa");
    expect(msg.threadId).toBe(thread.id);
  });

  it("creates a node and finds it by normalized name", async () => {
    const db = await freshDb();
    await createNode(db, { name: "Minneapolis", type: "Place", plane: "world" });
    const found = await findNodeByName(db, "  minneapolis ");
    expect(found?.name).toBe("Minneapolis");
  });

  it("finds a node by one of its aliases", async () => {
    const db = await freshDb();
    await createNode(db, { name: "-polis", type: "Root", plane: "language", aliases: ["polis"] });
    const found = await findNodeByName(db, "Polis");
    expect(found?.name).toBe("-polis");
  });

  it("returns null when no node matches", async () => {
    const db = await freshDb();
    expect(await findNodeByName(db, "nothing")).toBeNull();
  });

  it("creates an edge between two nodes", async () => {
    const db = await freshDb();
    const a = await createNode(db, { name: "Minneapolis", type: "Word", plane: "language" });
    const b = await createNode(db, { name: "-polis", type: "Root", plane: "language" });
    const edge = await createEdge(db, {
      sourceId: a.id, targetId: b.id, relation: "contains_root", kind: "explicit",
    });
    expect(edge.sourceId).toBe(a.id);
    expect(edge.targetId).toBe(b.id);
    expect(edge.relation).toBe("contains_root");
  });
});
```

- [ ] **Step 6: Run it and watch it fail**

Run: `npm test -- graph-repo`
Expected: FAIL — cannot find module `./graph-repo`.

- [ ] **Step 7: Implement `graph-repo.ts`**

`src/db/repo/graph-repo.ts`:
```ts
import { eq, or, sql } from "drizzle-orm";
import { nodes, edges, threads, messages } from "@/db/schema";
import { normalizeName } from "./normalize";
import type { TestDb } from "@/db/testing/test-db";
import type { Database } from "@/db/client";

type Db = Database | TestDb;

export type Node = typeof nodes.$inferSelect;
export type Edge = typeof edges.$inferSelect;
export type Thread = typeof threads.$inferSelect;
export type Message = typeof messages.$inferSelect;

export async function createThread(
  db: Db,
  input: { kind: string; title?: string },
): Promise<Thread> {
  const [row] = await db
    .insert(threads)
    .values({ kind: input.kind, title: input.title ?? "" })
    .returning();
  return row;
}

export async function addMessage(
  db: Db,
  input: { threadId: string; role: string; content: string },
): Promise<Message> {
  const [row] = await db.insert(messages).values(input).returning();
  return row;
}

export async function createNode(
  db: Db,
  input: {
    name: string;
    type: string;
    plane: string;
    summary?: string;
    aliases?: string[];
    origin?: string;
    sourceThreadId?: string;
  },
): Promise<Node> {
  const [row] = await db
    .insert(nodes)
    .values({
      name: input.name,
      normalizedName: normalizeName(input.name),
      type: input.type,
      plane: input.plane,
      summary: input.summary ?? "",
      aliases: input.aliases ?? [],
      origin: input.origin ?? "looked_up",
      sourceThreadId: input.sourceThreadId,
    })
    .returning();
  return row;
}

export async function findNodeByName(db: Db, name: string): Promise<Node | null> {
  const norm = normalizeName(name);
  const rows = await db
    .select()
    .from(nodes)
    .where(
      or(
        eq(nodes.normalizedName, norm),
        // alias arrays are stored lowercased-on-write? No — normalize at query time.
        sql`EXISTS (
          SELECT 1 FROM jsonb_array_elements_text(${nodes.aliases}) AS alias
          WHERE lower(trim(alias)) = ${norm}
        )`,
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function createEdge(
  db: Db,
  input: {
    sourceId: string;
    targetId: string;
    relation: string;
    description?: string;
    kind?: string;
    sourceThreadId?: string;
  },
): Promise<Edge> {
  const [row] = await db
    .insert(edges)
    .values({
      sourceId: input.sourceId,
      targetId: input.targetId,
      relation: input.relation,
      description: input.description ?? "",
      kind: input.kind ?? "explicit",
      sourceThreadId: input.sourceThreadId,
    })
    .returning();
  return row;
}
```

- [ ] **Step 8: Run it and watch it pass**

Run: `npm test -- graph-repo`
Expected: PASS (5 tests). If the alias `jsonb_array_elements_text` query errors under PGlite, confirm the aliases column is valid JSON (it defaults to `[]`); the test for alias matching must still pass.

- [ ] **Step 9: Commit**

```bash
git add src/db/repo/
git commit -m "feat: graph repository for nodes, edges, threads"
```

---

### Task 7: Single-password auth with signed session cookie

**Files:**
- Create: `src/auth/session.ts`
- Create: `src/auth/session.test.ts`
- Create: `src/app/api/login/route.ts`
- Create: `src/app/api/logout/route.ts`
- Create: `src/app/login/page.tsx`
- Create: `src/middleware.ts`

**Interfaces:**
- Consumes: `env()` (Task 2).
- Produces:
  - `createSessionToken(secret: string): Promise<string>` — signed JWT (`sub: "owner"`, 30-day expiry).
  - `verifySessionToken(token: string, secret: string): Promise<boolean>`.
  - `SESSION_COOKIE = "kg_session"`.
  - `POST /api/login` (body `{ password }`) → sets cookie on match, 401 otherwise.
  - `POST /api/logout` → clears cookie.
  - `middleware` protecting everything except `/login`, `/api/login`, and static assets.

- [ ] **Step 1: Write the failing session test**

`src/auth/session.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { createSessionToken, verifySessionToken } from "./session";

const secret = "test-secret-that-is-long-enough-1234567890";

describe("session tokens", () => {
  it("verifies a token it created", async () => {
    const token = await createSessionToken(secret);
    expect(await verifySessionToken(token, secret)).toBe(true);
  });
  it("rejects a tampered token", async () => {
    const token = await createSessionToken(secret);
    expect(await verifySessionToken(token + "x", secret)).toBe(false);
  });
  it("rejects a token signed with a different secret", async () => {
    const token = await createSessionToken(secret);
    expect(await verifySessionToken(token, "another-secret-long-enough-000000000000")).toBe(false);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test -- session`
Expected: FAIL — cannot find module `./session`.

- [ ] **Step 3: Implement `session.ts`**

`src/auth/session.ts`:
```ts
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "kg_session";
const ALG = "HS256";

function key(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(secret: string): Promise<string> {
  return new SignJWT({ sub: "owner" })
    .setProtectedHeader({ alg: ALG })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(key(secret));
}

export async function verifySessionToken(token: string, secret: string): Promise<boolean> {
  try {
    await jwtVerify(token, key(secret), { algorithms: [ALG] });
    return true;
  } catch {
    return false;
  }
}
```

- [ ] **Step 4: Run it and watch it pass**

Run: `npm test -- session`
Expected: PASS (3 tests).

- [ ] **Step 5: Implement the login route**

`src/app/api/login/route.ts`:
```ts
import { NextResponse } from "next/server";
import { env } from "@/config/env";
import { createSessionToken, SESSION_COOKIE } from "@/auth/session";

export async function POST(req: Request) {
  const { password } = (await req.json()) as { password?: string };
  if (!password || password !== env().appPassword) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const token = await createSessionToken(env().authSecret);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
```

- [ ] **Step 6: Implement the logout route**

`src/app/api/logout/route.ts`:
```ts
import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/auth/session";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
```

- [ ] **Step 7: Implement the login page**

`src/app/login/page.tsx`:
```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(false);
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (res.ok) router.replace("/");
    else setError(true);
  }

  return (
    <main style={{ maxWidth: 320, margin: "20vh auto", padding: 16 }}>
      <h1>Sign in</h1>
      <form onSubmit={submit}>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          style={{ width: "100%", padding: 8 }}
          autoFocus
        />
        <button type="submit" style={{ marginTop: 8, width: "100%", padding: 8 }}>
          Enter
        </button>
        {error && <p style={{ color: "crimson" }}>Wrong password.</p>}
      </form>
    </main>
  );
}
```

- [ ] **Step 8: Implement the middleware**

`src/middleware.ts`:
```ts
import { NextResponse, type NextRequest } from "next/server";
import { verifySessionToken, SESSION_COOKIE } from "@/auth/session";

const PUBLIC = ["/login", "/api/login"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const secret = process.env.AUTH_SECRET ?? "";
  if (token && (await verifySessionToken(token, secret))) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
```

- [ ] **Step 9: Verify build**

Run: `npm run build`
Expected: no type errors; routes `/api/login`, `/api/logout`, `/login` compile.

- [ ] **Step 10: Commit**

```bash
git add src/auth/ src/app/api/ src/app/login/ src/middleware.ts
git commit -m "feat: single-password auth with signed session cookie"
```

---

### Task 8: App shell with tab navigation

**Files:**
- Create: `src/app/(app)/layout.tsx`
- Create: `src/app/(app)/page.tsx` (Ask — placeholder)
- Create: `src/app/(app)/graph/page.tsx` (placeholder)
- Create: `src/app/(app)/connections/page.tsx` (placeholder)
- Create: `src/components/TabBar.tsx`
- Delete: `src/app/page.tsx` (replaced by the `(app)` group's page)

**Interfaces:**
- Consumes: nothing new (auth handled by middleware from Task 7).
- Produces: an authenticated shell with three routes — `/` (Ask), `/graph`, `/connections` — sharing a responsive tab bar (bottom bar on phone, side/top on desktop). Placeholder page bodies for Plan 2/3 to fill.

- [ ] **Step 1: Remove the scaffold home page**

Run: `git rm src/app/page.tsx`
(The route-group page below becomes the new `/`.)

- [ ] **Step 2: Write the TabBar component**

`src/components/TabBar.tsx`:
```tsx
"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Ask" },
  { href: "/graph", label: "Graph" },
  { href: "/connections", label: "Connections" },
];

export function TabBar() {
  const pathname = usePathname();
  return (
    <nav className="tabbar">
      {TABS.map((t) => {
        const active = t.href === "/" ? pathname === "/" : pathname.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={active ? "tab active" : "tab"}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
```

- [ ] **Step 3: Write the shell layout with responsive styles**

`src/app/(app)/layout.tsx`:
```tsx
import type { ReactNode } from "react";
import { TabBar } from "@/components/TabBar";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <main className="content">{children}</main>
      <TabBar />
    </div>
  );
}
```

Append to `src/app/globals.css`:
```css
.shell { display: flex; flex-direction: column; min-height: 100vh; }
.content { flex: 1; padding: 16px; }
.tabbar {
  display: flex; gap: 4px; padding: 8px;
  border-top: 1px solid rgba(128,128,128,0.3);
  position: sticky; bottom: 0; background: Canvas;
}
.tab { flex: 1; text-align: center; padding: 10px; text-decoration: none;
  border-radius: 8px; color: inherit; }
.tab.active { background: rgba(128,128,128,0.18); font-weight: 600; }
@media (min-width: 800px) {
  .shell { flex-direction: row-reverse; }
  .content { padding: 32px; }
  .tabbar { flex-direction: column; border-top: none;
    border-right: 1px solid rgba(128,128,128,0.3);
    position: sticky; top: 0; height: 100vh; width: 200px; }
  .tab { flex: none; text-align: left; }
}
```

- [ ] **Step 4: Write the three placeholder pages**

`src/app/(app)/page.tsx`:
```tsx
export default function AskPage() {
  return <section><h1>Ask</h1><p>Q&amp;A and capture arrive in Plan 2.</p></section>;
}
```

`src/app/(app)/graph/page.tsx`:
```tsx
export default function GraphPage() {
  return <section><h1>Graph</h1><p>Graph visualization arrives in Plan 3.</p></section>;
}
```

`src/app/(app)/connections/page.tsx`:
```tsx
export default function ConnectionsPage() {
  return <section><h1>Connections</h1><p>Connection inbox arrives in Plan 3.</p></section>;
}
```

- [ ] **Step 5: Verify build**

Run: `npm run build`
Expected: routes `/`, `/graph`, `/connections` compile under the `(app)` group; no type errors.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: responsive app shell with Ask/Graph/Connections tabs"
```

---

### Task 9: Deployment & database provisioning docs

**Files:**
- Create: `README.md`
- Create: `docs/deploy.md`

**Interfaces:**
- Consumes: everything above.
- Produces: reproducible instructions to provision Neon, set env vars on Vercel, run migrations, and deploy. No code.

- [ ] **Step 1: Write `README.md`**

````markdown
# Knowledge Graph Learning App

Personal, single-user knowledge base. Ask questions, capture what you learn,
and watch it assemble into an explorable knowledge graph.

## Local development

1. `npm install`
2. Copy `.env.example` to `.env` and fill in values:
   - `DATABASE_URL` — a Postgres connection string (Neon recommended)
   - `APP_PASSWORD` — the single password used to sign in
   - `AUTH_SECRET` — a random string, 32+ chars (`openssl rand -base64 32`)
3. `npm run db:migrate` to apply the schema
4. Seed the ontology once (Plan 2 wires a script; until then run the app —
   seeding is invoked by the pipeline).
5. `npm run dev`

## Tests

`npm test` — runs the full Vitest suite against in-memory PGlite. No external
database required.

## Deployment

See [docs/deploy.md](docs/deploy.md).
````

- [ ] **Step 2: Write `docs/deploy.md`**

````markdown
# Deployment (Vercel + Neon)

1. **Create the database:** sign in to Neon, create a project, copy the pooled
   connection string.
2. **Push the repo to GitHub**, then import it in Vercel.
3. **Set environment variables** in Vercel (Production + Preview):
   - `DATABASE_URL` — the Neon connection string
   - `APP_PASSWORD` — your chosen password
   - `AUTH_SECRET` — `openssl rand -base64 32`
4. **Run migrations** against Neon from your machine:
   ```bash
   DATABASE_URL="<neon-url>" npm run db:migrate
   ```
5. **Deploy** — Vercel builds on push. Visit the URL, sign in with
   `APP_PASSWORD`.

## Notes
- The app is single-user; anyone with the password has full access. Use a
  strong password.
- Data export (JSON) ships in Plan 3.
````

- [ ] **Step 3: Verify the suite is green end-to-end**

Run: `npm test`
Expected: all tests from Tasks 2, 4, 5, 6, 7 PASS.

Run: `npm run build`
Expected: production build succeeds.

- [ ] **Step 4: Commit**

```bash
git add README.md docs/deploy.md
git commit -m "docs: README and Vercel + Neon deployment guide"
```

---

## Plan Complete

At the end of this plan you have: a deployable, password-protected Next.js app;
a migrated knowledge-graph schema; a tested repository + ontology layer; and a
responsive three-tab shell. **Plan 2** builds the Q&A + capture + extraction →
resolve → connect pipeline on top of this foundation. **Plan 3** builds the
graph visualization, node detail panel, connections inbox, and JSON export.
