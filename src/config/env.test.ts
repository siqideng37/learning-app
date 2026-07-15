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
