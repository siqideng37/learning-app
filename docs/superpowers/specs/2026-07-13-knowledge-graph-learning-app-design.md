# Knowledge Graph Learning App — Design

**Date:** 2026-07-13
**Status:** Approved (pending written-spec review)

## Purpose

A personal tool for continuously expanding a knowledge base. It captures the
casual, curiosity-driven Q&A that today happens ephemerally (e.g. "what does
'Minneapolis' mean?" on a road trip) and turns it into durable, connected
knowledge. Knowledge is stored as a **knowledge graph** so that learning
compounds: new pieces attach to what's already known, and latent connections
between separate pieces are surfaced to prompt deeper, more foundational
understanding ("meta learning").

## Goals

1. Move the whole "ask a question → get an answer → ask follow-ups" loop into
   one place, instead of it evaporating in working memory.
2. Automatically turn what's learned into graph entities and relationships,
   with near-zero friction.
3. Surface meaningful, non-obvious connections between pieces of knowledge and
   gently prompt further learning.
4. Provide a friendly, simple, well-designed UI for both capturing and
   exploring knowledge, on phone and desktop.

## Non-Goals (v1)

- Spaced-repetition / quiz-style review sessions.
- Voice input, rich media.
- Multi-user, sharing, collaboration.
- Advanced graph analytics / multiple layout algorithms.

## Product Decisions (from brainstorming)

- **Platform:** responsive web app, good on phone and desktop from day one.
- **Q&A:** built-in AI Q&A *and* paste-in capture of things learned elsewhere.
- **Extraction control:** silent auto-write into the graph; correct later. No
  confirm-before-write friction.
- **Connection nudge:** gentle, dismissible inline prompt (rate-limited to at
  most one per session); inferred edges are *always* drawn in the graph
  regardless of whether a nudge fires.
- **Hosting/data:** cloud-hosted, single-user, reachable from any device via
  URL with a minimal real login. Full JSON export available anytime.

## Data Model

Four core concepts.

### Node (entity / concept)
- `name`
- `type` — from a controlled-but-extensible registry (see Living Ontology).
- `plane` — which plane of knowledge it lives on: `world` (referents: places,
  people, events, objects, concepts) or `language` (lexical: words, roots,
  languages). Extensible.
- `summary` — short prose description (holds nuance the triples can't).
- `aliases[]`
- `embedding` — vector for similarity search (Voyage `voyage-3`).
- `provenance` — which thread/source it came from; supports trust judgments.
- `origin` — `looked_up` (from web/LLM) vs `self_authored` (user's own thought).
- `created_at`

### Edge (relationship)
- `source → relation → target`
- `relation` — from the controlled-but-extensible relation registry.
- `description` — short prose.
- `kind` — `explicit` (stated in what was learned) vs `inferred` (system spotted
  a latent link). Inferred edges carry the "new connection" badge.
- `created_at`

### Thread (learning moment)
- A Q&A conversation *or* a paste-in capture, with its messages preserved.
- Nodes/edges link back to the thread that birthed them → every fact is
  traceable to how it was learned. The graph is the index; threads are the
  full text.

### Connection suggestion (pending nudge)
- The new node, the related node(s), a one-line "why this is interesting."
- `status` — `pending` / `explored` / `dismissed`.

## The Two-Plane Model & Word/Referent Separation

Entities can exist on two planes, and the *same label* can appear on both
without conflict, because they are distinct nodes:

```
[City: Minneapolis] --has_name--> [Word: "Minneapolis"]
                                        |
                          contains_root / \ contains_root
                                      /     \
                        [Root: minne-]     [Root: -polis] --from_language--> [Language: Greek]
                                                  ^
                              contains_root  +----+---------+  contains_root
                                    [Word: Annapolis]  [Word: metropolis] ...
```

This gives the graph *depth* rather than a flat list of equal nodes. Shared
roots (e.g. `-polis`) become **hub nodes** that connect many words — which is
exactly where the cross-cutting, curiosity-driven connections live.

**Split rule (balance):** we do *not* split every entity into word + referent.
The lexical decomposition is created **only when the lexical aspect is itself
the object of curiosity** (e.g. "what does 'Minneapolis' *mean*?"). Learning
"Minneapolis is the largest city in Minnesota" just creates a `Place` node.

## Living Ontology (controlled-but-extensible types)

Neither infinite free-form types (→ fragmentation: `City`/`city`/`UrbanArea`)
nor a rigid fixed schema (→ can't grow with curiosity). Instead:

- A **node-type registry** and a **relation registry**, seeded with a starter
  vocabulary:
  - Node types: `Place, Person, Organization, Event, Object, Concept, Word,
    Root, Language` (extensible).
  - Relations: `has_name, contains_root, located_in, derived_from, part_of`
    (extensible).
- The extractor is given the current vocabulary and instructed to **reuse an
  existing type/relation whenever one fits**, proposing a new one only when
  nothing does. New proposals are tracked so the ontology grows *deliberately*.
- `plane` on each node enables coloring and filtering the graph by plane.

## Pipeline (what happens when knowledge comes in)

Both entry points (typed question → Claude answers, or pasted text/snippet/link)
feed the same pipeline. Steps 2–4 run **silently after** the answer
(auto-write), so the user keeps going while the graph fills in.

1. **Answer** (Q&A only): Claude answers, streaming; follow-ups continue the
   thread. Relevant existing graph nodes are retrieved and passed as context so
   answers **build on prior learning** (closing the meta-learning loop).
2. **Extract:** a Claude pass with a structured schema pulls entities +
   relationships from the exchange. Captures only entities actually present —
   it does **not** proactively fan out to fetch neighbors (rabbit-hole control:
   the graph grows at the pace of real curiosity).
3. **Resolve:** match each extracted entity against existing nodes — exact/alias
   name match first, then high embedding similarity → merge; otherwise create a
   new node and embed it. Disambiguation: never merge across incompatible
   senses/types (e.g. "Paris, France" vs "Paris, Texas" vs "Paris of Troy").
   Conflicting new knowledge is flagged as a **contradiction to review**, not
   silently overwritten.
4. **Connect** (meta-learning): for each new node, find nearby existing nodes
   via embedding similarity and ask Claude whether there's a *meaningful* latent
   connection. Real ones become **inferred edges** (always drawn). Connections
   are scored for **non-obviousness** — a shared hub (`-polis`) or a surprising
   cross-plane/domain bridge is nudge-worthy; a trivial same-category
   coincidence ("both cities") is drawn but **not** nudged. A high-confidence,
   interesting connection raises a gentle inline prompt, rate-limited to at most
   one per session. That rate-limit is the primary "balance" lever.

## UI Surfaces (responsive, phone + desktop)

- **Ask** (home): clean chat. Type → streamed answer → follow-ups. Silent
  extraction behind the scenes. Gentle connection nudges appear inline as
  dismissible chips. A paste/capture button lives here for text/snippets/links
  learned elsewhere, and for plain self-authored notes/thoughts (first-class,
  tagged as yours).
- **Graph:** interactive force-directed graph. Nodes colored by type, sized by
  connectedness (hubs pop). Filter by plane (world / language) and type; search
  by name. Tap a node → detail panel: summary, edges, and the threads it came
  from. Inferred edges wear the "new connection" badge. On phone the panel is a
  bottom sheet; the graph is pan/zoomable.
- **Connections inbox** (light): running list of surfaced-but-unexplored
  connections; each explorable (opens a seeded question) or dismissible. Calm
  home for nudges not acted on in the moment.

Default tab on phone is **Ask**.

## Granularity Rule (node vs property)

Values only ever "about" one entity (population, a date, a height) are stored as
**properties**; anything other things might connect to (a root, a person, a
concept, a place) is a **node**. Test: "would I ever want an edge pointing at
this?"

## Tech Stack & Operations

- **App:** Next.js (App Router, TypeScript) — React front end + API routes in
  one codebase.
- **DB:** Postgres + `pgvector` on **Neon** (serverless). ORM: **Drizzle**.
- **LLM:** Claude via the Anthropic SDK — `claude-sonnet-5` for Q&A + connection
  judgment; a cheaper pass for bulk extraction. **Embeddings:** Voyage AI
  `voyage-3` (one extra API key).
- **Graph viz:** `react-force-graph` (canvas/WebGL; works on mobile).
- **Auth:** single-user but public internet → minimal real login (magic-link or
  single password via Auth.js).
- **Deploy:** Vercel (app) + Neon (DB). Extraction runs after the answer via
  Vercel `after()`/`waitUntil` so it never blocks the response and stays
  serverless-friendly.
- **Export:** one-click JSON dump of the full graph + threads, anytime.

## Testing

- Unit tests (Vitest) on the deterministic core: entity resolution, graph write
  ops, ontology reuse logic, connection non-obviousness scoring — LLM mocked.
- A couple of Playwright smoke tests for the Ask → graph flow.

## Open Items (revisit after prototype)

All the modeling defaults (granularity, non-obviousness scoring, graph→answer
feedback, prose storage, contradiction/homonym handling, rabbit-hole control,
self-authored notes) are adopted as defaults for v1 and will be revised once we
can see and use a prototype.
