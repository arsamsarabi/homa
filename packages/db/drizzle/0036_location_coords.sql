ALTER TABLE "booking_types" ADD COLUMN "location" text;--> statement-breakpoint
ALTER TABLE "booking_types" ADD COLUMN "location_lat" double precision;--> statement-breakpoint
ALTER TABLE "booking_types" ADD COLUMN "location_lng" double precision;--> statement-breakpoint
ALTER TABLE "event_overrides" ADD COLUMN "location_lat" double precision;--> statement-breakpoint
ALTER TABLE "event_overrides" ADD COLUMN "location_lng" double precision;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "location_lat" double precision;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "location_lng" double precision;--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "location_lat" double precision;--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "location_lng" double precision;--> statement-breakpoint
ALTER TABLE "booking_types" ADD CONSTRAINT "booking_types_location_coords" CHECK (("booking_types"."location_lat" is null and "booking_types"."location_lng" is null) or ("booking_types"."location_lat" is not null and "booking_types"."location_lng" is not null and "booking_types"."location_lat" between -90 and 90 and "booking_types"."location_lng" between -180 and 180));--> statement-breakpoint
ALTER TABLE "event_overrides" ADD CONSTRAINT "event_overrides_location_coords" CHECK (("event_overrides"."location_lat" is null and "event_overrides"."location_lng" is null) or ("event_overrides"."location_lat" is not null and "event_overrides"."location_lng" is not null and "event_overrides"."location_lat" between -90 and 90 and "event_overrides"."location_lng" between -180 and 180));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_location_coords" CHECK (("events"."location_lat" is null and "events"."location_lng" is null) or ("events"."location_lat" is not null and "events"."location_lng" is not null and "events"."location_lat" between -90 and 90 and "events"."location_lng" between -180 and 180));--> statement-breakpoint
ALTER TABLE "polls" ADD CONSTRAINT "polls_location_coords" CHECK (("polls"."location_lat" is null and "polls"."location_lng" is null) or ("polls"."location_lat" is not null and "polls"."location_lng" is not null and "polls"."location_lat" between -90 and 90 and "polls"."location_lng" between -180 and 180));