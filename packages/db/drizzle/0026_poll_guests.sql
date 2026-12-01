ALTER TABLE "poll_participants" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "poll_participants" ADD COLUMN "guest_email" text;--> statement-breakpoint
ALTER TABLE "poll_participants" ADD COLUMN "guest_name" text;--> statement-breakpoint
ALTER TABLE "poll_participants" ADD COLUMN "link_version" integer;--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "join_version" integer;--> statement-breakpoint
ALTER TABLE "poll_participants" ADD CONSTRAINT "poll_participants_poll_email_key" UNIQUE("poll_id","guest_email");--> statement-breakpoint
ALTER TABLE "poll_participants" ADD CONSTRAINT "poll_participants_member_or_guest" CHECK (("poll_participants"."user_id" is not null) <> ("poll_participants"."link_version" is not null));