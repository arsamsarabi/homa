CREATE TABLE "poll_marks" (
	"participant_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"level" text NOT NULL,
	CONSTRAINT "poll_marks_participant_id_at_pk" PRIMARY KEY("participant_id","at")
);
--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "window_from" date;--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "window_to" date;--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "min_nights" integer;--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "max_nights" integer;--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "start_days" integer;--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "weekend" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "day_from" integer;--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "day_to" integer;--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "final_start" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "final_end" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "poll_marks" ADD CONSTRAINT "poll_marks_participant_id_poll_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."poll_participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "polls" ADD CONSTRAINT "polls_mode_fields" CHECK (coalesce(case "polls"."mode"
        when 'slots' then "polls"."window_from" is null and "polls"."min_nights" is null and "polls"."day_from" is null
        when 'trip' then "polls"."window_from" is not null and "polls"."window_to" >= "polls"."window_from"
          and "polls"."min_nights" between 1 and 30 and "polls"."max_nights" between "polls"."min_nights" and 30
        else "polls"."window_from" is not null and "polls"."window_to" >= "polls"."window_from"
          and "polls"."day_from" between 0 and 1410 and "polls"."day_to" between "polls"."day_from" + 30 and 1440 end, false));
--> statement-breakpoint
UPDATE "polls" SET "final_start" = s."start_at", "final_end" = s."end_at"
FROM "poll_slots" s WHERE s."id" = "polls"."final_slot_id";
