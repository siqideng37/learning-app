export const EMBEDDING_DIMENSIONS = 1024;

export interface EmbeddingClient {
  embed(texts: string[]): Promise<number[][]>;
}
