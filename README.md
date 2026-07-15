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
