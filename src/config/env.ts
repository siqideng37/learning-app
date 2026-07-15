import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_PASSWORD: z.string().min(1),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
});

export interface Env {
  databaseUrl: string;
  appPassword: string;
  authSecret: string;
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
  };
}

let cached: Env | null = null;
export function env(): Env {
  if (!cached) cached = loadEnv(process.env);
  return cached;
}
