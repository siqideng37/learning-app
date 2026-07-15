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
