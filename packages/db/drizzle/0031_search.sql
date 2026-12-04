-- Search (9a): a generated full-text column on events, tasks and routines, and trigram indexes on
-- their titles for typos. The `simple` config only lowercases, so Persian is never stemmed away.
-- Hand-written (drizzle-kit generate --custom): the columns stay out of the Drizzle schema so
-- ordinary row selects don't carry a tsvector; @homa/db's search repo reads them by name.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "search" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple'::regconfig, coalesce("summary", '')), 'A')
  || setweight(to_tsvector('simple'::regconfig, coalesce("location", '')), 'B')
  || setweight(to_tsvector('simple'::regconfig, coalesce("description", '')), 'C')
) STORED;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "search" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple'::regconfig, coalesce("title", '')), 'A')
  || setweight(to_tsvector('simple'::regconfig, coalesce("notes", '')), 'B')
) STORED;--> statement-breakpoint
ALTER TABLE "routines" ADD COLUMN "search" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple'::regconfig, coalesce("title", '')), 'A')
  || setweight(to_tsvector('simple'::regconfig, coalesce("notes", '')), 'B')
) STORED;--> statement-breakpoint
CREATE INDEX "events_search_idx" ON "events" USING gin ("search");--> statement-breakpoint
CREATE INDEX "tasks_search_idx" ON "tasks" USING gin ("search");--> statement-breakpoint
CREATE INDEX "routines_search_idx" ON "routines" USING gin ("search");--> statement-breakpoint
CREATE INDEX "events_summary_trgm_idx" ON "events" USING gin ("summary" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "tasks_title_trgm_idx" ON "tasks" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "routines_title_trgm_idx" ON "routines" USING gin ("title" gin_trgm_ops);
