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
