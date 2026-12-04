CREATE TABLE "booking_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"duration_minutes" integer NOT NULL,
	"hours" jsonb NOT NULL,
	"buffer_before" integer DEFAULT 0 NOT NULL,
	"buffer_after" integer DEFAULT 0 NOT NULL,
	"min_notice_minutes" integer DEFAULT 240 NOT NULL,
	"max_days_ahead" integer DEFAULT 30 NOT NULL,
	"calendar_id" uuid NOT NULL,
	"tz" text NOT NULL,
	"requires_approval" boolean DEFAULT false NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_types_user_slug_key" UNIQUE("user_id","slug"),
	CONSTRAINT "booking_types_slug" CHECK ("booking_types"."slug" ~ '^[a-z0-9-]{1,60}$'),
	CONSTRAINT "booking_types_duration" CHECK ("booking_types"."duration_minutes" between 15 and 240),
	CONSTRAINT "booking_types_buffers" CHECK ("booking_types"."buffer_before" between 0 and 240 and "booking_types"."buffer_after" between 0 and 240),
	CONSTRAINT "booking_types_notice" CHECK ("booking_types"."min_notice_minutes" between 0 and 43200),
	CONSTRAINT "booking_types_days_ahead" CHECK ("booking_types"."max_days_ahead" between 1 and 365)
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_type_id" uuid NOT NULL,
	"event_id" uuid,
	"guest_name" text NOT NULL,
	"guest_email" text NOT NULL,
	"guest_tz" text NOT NULL,
	"guest_language" text DEFAULT 'en' NOT NULL,
	"note" text,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"cancel_token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "bookings_cancel_token_hash_unique" UNIQUE("cancel_token_hash"),
	CONSTRAINT "bookings_status" CHECK ("bookings"."status" in ('pending', 'confirmed', 'declined', 'cancelled', 'expired')),
	CONSTRAINT "bookings_times" CHECK ("bookings"."start_at" < "bookings"."end_at")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "username" text;--> statement-breakpoint
-- Backfill: each user gets a username from their name, else their email's local part, else "user",
-- lower-cased to a-z, 0-9 and dashes, and numbered (-2, -3, …) when taken. Oldest accounts first.
-- Mirrors usernameBase in @homa/core/booking; cancel, approve and decline are reserved (/b/ links).
DO $$
DECLARE
  u record;
  base text;
  candidate text;
  n int;
BEGIN
  FOR u IN SELECT id, name, email FROM users WHERE username IS NULL ORDER BY created_at, id LOOP
    base := left(trim(both '-' from regexp_replace(lower(u.name), '[^a-z0-9]+', '-', 'g')), 26);
    base := trim(both '-' from base);
    IF length(base) < 3 THEN
      base := left(trim(both '-' from regexp_replace(lower(split_part(u.email, '@', 1)), '[^a-z0-9]+', '-', 'g')), 26);
      base := trim(both '-' from base);
    END IF;
    IF length(base) < 3 THEN
      base := 'user';
    END IF;
    candidate := base;
    n := 1;
    WHILE candidate IN ('cancel', 'approve', 'decline') OR EXISTS (SELECT 1 FROM users WHERE username = candidate) LOOP
      n := n + 1;
      candidate := base || '-' || n;
    END LOOP;
    UPDATE users SET username = candidate WHERE id = u.id;
  END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "booking_types" ADD CONSTRAINT "booking_types_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_types" ADD CONSTRAINT "booking_types_calendar_id_calendars_id_fk" FOREIGN KEY ("calendar_id") REFERENCES "public"."calendars"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_booking_type_id_booking_types_id_fk" FOREIGN KEY ("booking_type_id") REFERENCES "public"."booking_types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_types_calendar_idx" ON "booking_types" USING btree ("calendar_id");--> statement-breakpoint
CREATE INDEX "bookings_type_start_idx" ON "bookings" USING btree ("booking_type_id","start_at");--> statement-breakpoint
CREATE INDEX "bookings_pending_idx" ON "bookings" USING btree ("created_at") WHERE "bookings"."status" = 'pending';--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_username_unique" UNIQUE("username");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_username" CHECK ("users"."username" ~ '^[a-z0-9-]{3,30}$');