ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "search_vector" tsvector;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customers_search_vector_idx" ON "customers" USING GIN ("search_vector");
--> statement-breakpoint
UPDATE "customers"
SET "search_vector" = to_tsvector(
  'simple',
  coalesce("name", '') || ' ' || coalesce("email", '')
);