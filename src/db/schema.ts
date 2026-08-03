import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  index,
  vector,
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
    embedding: vector("embedding", { dimensions: 1024 }),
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
