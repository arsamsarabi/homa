ALTER TABLE "users" ADD COLUMN "palette" text DEFAULT 'system' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_palette" CHECK ("users"."palette" in ('system', 'homa-light', 'homa-dark', 'citron-light', 'citron-dark', 'ember-light', 'ember-dark', 'catppuccin-light', 'catppuccin-dark', 'frappe-light', 'frappe-dark', 'gruvbox-light', 'gruvbox-dark'));
