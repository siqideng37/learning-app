import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_PASSWORD: z.string().min(1),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  ANTHROPIC_API_KEY: z.string().min(1),
  VOYAGE_API_KEY: z.string().min(1),
  LLM_MODEL: z.string().min(1).default("claude-sonnet-5"),
  EMBEDDING_MODEL: z.string().min(1).default("voyage-3.5"),
  // Optional: point the Anthropic-SDK client at an Anthropic-compatible
  // endpoint (e.g. Moonshot/Kimi). Unset → the real Anthropic API.
  LLM_BASE_URL: z.string().min(1).optional(),
});

export interface Env {
  databaseUrl: string;
  appPassword: string;
  authSecret: string;
  anthropicApiKey: string;
  voyageApiKey: string;
  llmModel: string;
  embeddingModel: string;
  llmBaseUrl?: string;
}

export function loadEnv(source: Record<string, string | undefined>): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment: ${issues}`);
  }
  return {
    databaseUrl: parsed.data.DATABASE_URL,
    appPassword: parsed.data.APP_PASSWORD,
    authSecret: parsed.data.AUTH_SECRET,
    anthropicApiKey: parsed.data.ANTHROPIC_API_KEY,
    voyageApiKey: parsed.data.VOYAGE_API_KEY,
    llmModel: parsed.data.LLM_MODEL,
    embeddingModel: parsed.data.EMBEDDING_MODEL,
    llmBaseUrl: parsed.data.LLM_BASE_URL,
  };
}

let cached: Env | null = null;
export function env(): Env {
  if (!cached) cached = loadEnv(process.env);
  return cached;
}
