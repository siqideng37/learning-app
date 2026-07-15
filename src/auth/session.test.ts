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
