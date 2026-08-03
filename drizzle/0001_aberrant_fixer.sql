CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
ALTER TABLE "nodes" ADD COLUMN "embedding" vector(1024);