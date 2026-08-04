import { describe, it, expect } from "vitest";
import { loadEnv } from "./env";

describe("loadEnv", () => {
  it("returns parsed config with model defaults", () => {
    const env = loadEnv({
      DATABASE_URL: "postgresql://u:p@h/db",
      APP_PASSWORD: "secret",
      AUTH_SECRET: "x".repeat(32),
      ANTHROPIC_API_KEY: "sk-ant-xxx",
      VOYAGE_API_KEY: "pa-xxx",
    });
    expect(env).toEqual({
      databaseUrl: "postgresql://u:p@h/db",
      appPassword: "secret",
      authSecret: "x".repeat(32),
      anthropicApiKey: "sk-ant-xxx",
      voyageApiKey: "pa-xxx",
      llmModel: "claude-sonnet-5",
      embeddingModel: "voyage-3.5",
    });
  });

  it("honors model overrides", () => {
    const env = loadEnv({
      DATABASE_URL: "x", APP_PASSWORD: "y", AUTH_SECRET: "z".repeat(32),
      ANTHROPIC_API_KEY: "a", VOYAGE_API_KEY: "b",
      LLM_MODEL: "claude-opus-4-8", EMBEDDING_MODEL: "voyage-3.5-lite",
    });
    expect(env.llmModel).toBe("claude-opus-4-8");
    expect(env.embeddingModel).toBe("voyage-3.5-lite");
  });

  it("honors LLM_BASE_URL when set, and is undefined when absent", () => {
    const base = {
      DATABASE_URL: "x", APP_PASSWORD: "y", AUTH_SECRET: "z".repeat(32),
      ANTHROPIC_API_KEY: "a", VOYAGE_API_KEY: "b",
    };
    expect(loadEnv(base).llmBaseUrl).toBeUndefined();
    expect(
      loadEnv({ ...base, LLM_BASE_URL: "https://api.moonshot.ai/anthropic" }).llmBaseUrl,
    ).toBe("https://api.moonshot.ai/anthropic");
  });

  it("throws listing all missing keys", () => {
    expect(() => loadEnv({})).toThrowError(/DATABASE_URL.*APP_PASSWORD.*AUTH_SECRET.*ANTHROPIC_API_KEY.*VOYAGE_API_KEY/s);
  });

  it("rejects an AUTH_SECRET shorter than 32 chars", () => {
    expect(() =>
      loadEnv({ DATABASE_URL: "x", APP_PASSWORD: "y", AUTH_SECRET: "short" }),
    ).toThrowError(/AUTH_SECRET/);
  });
});
