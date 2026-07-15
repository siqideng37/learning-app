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
