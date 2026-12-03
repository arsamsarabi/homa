CREATE TABLE "plan_confirmations" (
	"user_id" text NOT NULL,
	"key" text NOT NULL,
	"result" jsonb NOT NULL,
	"body_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_confirmations_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "planning_hours" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "plan_suggest_undated" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "estimate_minutes" smallint;--> statement-breakpoint
ALTER TABLE "plan_confirmations" ADD CONSTRAINT "plan_confirmations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_estimate_range" CHECK ("tasks"."estimate_minutes" is null or "tasks"."estimate_minutes" between 15 and 240);