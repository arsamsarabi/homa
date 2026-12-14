ALTER TABLE "routine_runs" ADD COLUMN "completion_note" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "completion_note" text;--> statement-breakpoint
ALTER TABLE "routine_runs" ADD CONSTRAINT "routine_runs_completion_note" CHECK ("routine_runs"."completion_note" is null or char_length("routine_runs"."completion_note") <= 500);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_completion_note" CHECK ("tasks"."completion_note" is null or char_length("tasks"."completion_note") <= 500);