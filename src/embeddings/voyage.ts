import type { EmbeddingClient } from "./types";

interface VoyageResponse {
  data: { embedding: number[] }[];
}

export class VoyageEmbeddingClient implements EmbeddingClient {
  private apiKey: string;
  private model: string;
  private fetchImpl: typeof fetch;

  constructor(opts: { apiKey: string; model: string; fetchImpl?: typeof fetch }) {
    this.apiKey = opts.apiKey;
    this.model = opts.model;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async embed(texts: string[]): Promise<number[][]> {
    const res = await this.fetchImpl("https://api.voyageai.com/v1/embeddings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ input: texts, model: this.model }),
    });
    if (!res.ok) {
      throw new Error(`Voyage embedding request failed: ${res.status}`);
    }
    const json = (await res.json()) as VoyageResponse;
    return json.data.map((d) => d.embedding);
  }
}
