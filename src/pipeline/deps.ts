import { getDb } from "@/db/client";
import { env } from "@/config/env";
import { AnthropicLlmClient } from "@/llm/anthropic";
import { VoyageEmbeddingClient } from "@/embeddings/voyage";

export function getPipelineDeps() {
  const cfg = env();
  return {
    db: getDb(),
    llm: new AnthropicLlmClient({ apiKey: cfg.anthropicApiKey, model: cfg.llmModel, baseURL: cfg.llmBaseUrl }),
    embeddings: new VoyageEmbeddingClient({ apiKey: cfg.voyageApiKey, model: cfg.embeddingModel }),
  };
}
