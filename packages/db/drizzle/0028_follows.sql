CREATE TABLE "person_grants" (
	"owner_id" text NOT NULL,
	"grantee_id" text NOT NULL,
	"level" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_grants_owner_id_grantee_id_pk" PRIMARY KEY("owner_id","grantee_id"),
	CONSTRAINT "person_grants_level" CHECK ("person_grants"."level" in ('none', 'freebusy', 'read'))
);
--> statement-breakpoint
ALTER TABLE "person_grants" ADD CONSTRAINT "person_grants_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_grants" ADD CONSTRAINT "person_grants_grantee_id_users_id_fk" FOREIGN KEY ("grantee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "person_grants_grantee_idx" ON "person_grants" USING btree ("grantee_id");