CREATE TABLE "routine_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"routine_id" uuid NOT NULL,
	"event_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"checked_at" timestamp with time zone,
	"nudged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "routine_runs_event_id_unique" UNIQUE("event_id"),
	CONSTRAINT "routine_runs_status" CHECK ("routine_runs"."status" in ('open', 'done', 'skipped'))
);
--> statement-breakpoint
CREATE TABLE "routines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"color" text DEFAULT '#7d7fa3' NOT NULL,
	"notes" text,
	"duration_minutes" integer NOT NULL,
	"per_week" smallint NOT NULL,
	"days" smallint DEFAULT 127 NOT NULL,
	"time_of_day" text DEFAULT 'any' NOT NULL,
	"window_from" smallint,
	"window_to" smallint,
	"calendar_id" uuid,
	"reminder_minutes" integer,
	"participants" text[] DEFAULT '{}' NOT NULL,
	"nudge" boolean DEFAULT true NOT NULL,
	"tz" text NOT NULL,
	"last_placed_on" date,
	"paused_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "routines_duration" CHECK ("routines"."duration_minutes" between 5 and 720),
	CONSTRAINT "routines_per_week" CHECK ("routines"."per_week" between 1 and 14),
	CONSTRAINT "routines_days" CHECK ("routines"."days" between 1 and 127),
	CONSTRAINT "routines_time_of_day" CHECK ("routines"."time_of_day" in ('any', 'morning', 'afternoon', 'evening', 'custom')),
	CONSTRAINT "routines_window" CHECK ("routines"."time_of_day" <> 'custom' or ("routines"."window_from" is not null and "routines"."window_to" is not null and "routines"."window_from" >= 0 and "routines"."window_to" <= 1440 and "routines"."window_from" < "routines"."window_to")),
	CONSTRAINT "routines_reminder" CHECK ("routines"."reminder_minutes" is null or "routines"."reminder_minutes" between 0 and 40320)
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "routine_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "routine_run_id" uuid;--> statement-breakpoint
ALTER TABLE "routine_runs" ADD CONSTRAINT "routine_runs_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_runs" ADD CONSTRAINT "routine_runs_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_calendar_id_calendars_id_fk" FOREIGN KEY ("calendar_id") REFERENCES "public"."calendars"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "routine_runs_routine_idx" ON "routine_runs" USING btree ("routine_id","starts_at");--> statement-breakpoint
CREATE INDEX "routine_runs_nudge_idx" ON "routine_runs" USING btree ("ends_at") WHERE "routine_runs"."status" = 'open' and "routine_runs"."nudged_at" is null;--> statement-breakpoint
CREATE INDEX "routines_user_idx" ON "routines" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_routine_run_id_routine_runs_id_fk" FOREIGN KEY ("routine_run_id") REFERENCES "public"."routine_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_routine_idx" ON "events" USING btree ("routine_id");