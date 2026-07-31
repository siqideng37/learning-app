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
