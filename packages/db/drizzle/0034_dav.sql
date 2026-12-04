CREATE TABLE "dav_changes" (
	"calendar_id" uuid NOT NULL,
	"uid" text NOT NULL,
	"name" text,
	"seq" bigserial NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dav_changes_calendar_id_uid_pk" PRIMARY KEY("calendar_id","uid")
);
--> statement-breakpoint
CREATE TABLE "dav_task_changes" (
	"user_id" text NOT NULL,
	"uid" text NOT NULL,
	"name" text,
	"seq" bigserial NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dav_task_changes_user_id_uid_pk" PRIMARY KEY("user_id","uid")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "dav_tasks" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "dav_changes" ADD CONSTRAINT "dav_changes_calendar_id_calendars_id_fk" FOREIGN KEY ("calendar_id") REFERENCES "public"."calendars"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dav_task_changes" ADD CONSTRAINT "dav_task_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dav_changes_calendar_seq_idx" ON "dav_changes" USING btree ("calendar_id","seq");--> statement-breakpoint
CREATE INDEX "dav_task_changes_user_seq_idx" ON "dav_task_changes" USING btree ("user_id","seq");--> statement-breakpoint
-- Hand-written (9d): triggers keep the change log in step with every write, in its own transaction.
CREATE FUNCTION dav_touch_event(p_calendar uuid, p_uid text, p_deleted boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  -- Only native calendars are served. During a cascade the calendar is already gone: skip.
  IF EXISTS (SELECT 1 FROM calendars WHERE id = p_calendar AND connection_id IS NULL) THEN
    -- One writer per collection until commit, so change numbers commit in order and a client never
    -- misses one that commits after a higher one it already synced past. CalDAV writes take the
    -- same lock first (repo.lockDavObject).
    PERFORM pg_advisory_xact_lock(hashtext('dav:' || p_calendar::text));
    INSERT INTO dav_changes (calendar_id, uid, deleted) VALUES (p_calendar, p_uid, p_deleted)
    ON CONFLICT (calendar_id, uid) DO UPDATE SET seq = nextval('dav_changes_seq_seq'), deleted = excluded.deleted, at = now();
  END IF;
END $$;--> statement-breakpoint
CREATE FUNCTION dav_events_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM dav_touch_event(OLD.calendar_id, OLD.uid, true);
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND (OLD.calendar_id, OLD.uid) IS DISTINCT FROM (NEW.calendar_id, NEW.uid) THEN
    PERFORM dav_touch_event(OLD.calendar_id, OLD.uid, true);
  END IF;
  PERFORM dav_touch_event(NEW.calendar_id, NEW.uid, false);
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER dav_events AFTER INSERT OR DELETE ON events FOR EACH ROW EXECUTE FUNCTION dav_events_changed();--> statement-breakpoint
-- Only columns a client sees: re-expanding the cache (expanded_until) or sync bookkeeping isn't a change.
CREATE TRIGGER dav_events_update AFTER UPDATE ON events FOR EACH ROW
  WHEN ((OLD.calendar_id, OLD.uid, OLD.summary, OLD.description, OLD.location, OLD.start_at, OLD.end_at, OLD.all_day, OLD.tz, OLD.rrule, OLD.exdates, OLD.rdates)
    IS DISTINCT FROM (NEW.calendar_id, NEW.uid, NEW.summary, NEW.description, NEW.location, NEW.start_at, NEW.end_at, NEW.all_day, NEW.tz, NEW.rrule, NEW.exdates, NEW.rdates))
  EXECUTE FUNCTION dav_events_changed();--> statement-breakpoint
-- Overrides and event reminders are part of their event's object.
CREATE FUNCTION dav_event_part_changed() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  ev uuid;
  e record;
BEGIN
  IF TG_OP = 'DELETE' THEN ev := OLD.event_id; ELSE ev := NEW.event_id; END IF;
  IF ev IS NOT NULL THEN
    SELECT calendar_id, uid INTO e FROM events WHERE id = ev;
    IF FOUND THEN PERFORM dav_touch_event(e.calendar_id, e.uid, false); END IF;
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER dav_event_overrides AFTER INSERT OR UPDATE OR DELETE ON event_overrides FOR EACH ROW EXECUTE FUNCTION dav_event_part_changed();--> statement-breakpoint
CREATE TRIGGER dav_event_reminders AFTER INSERT OR UPDATE OF minutes_before, action OR DELETE ON reminders FOR EACH ROW EXECUTE FUNCTION dav_event_part_changed();--> statement-breakpoint
CREATE FUNCTION dav_touch_task(p_user text, p_uid text, p_deleted boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM users WHERE id = p_user) THEN
    PERFORM pg_advisory_xact_lock(hashtext('dav-tasks:' || p_user));
    INSERT INTO dav_task_changes (user_id, uid, deleted) VALUES (p_user, p_uid, p_deleted)
    ON CONFLICT (user_id, uid) DO UPDATE SET seq = nextval('dav_task_changes_seq_seq'), deleted = excluded.deleted, at = now();
  END IF;
END $$;--> statement-breakpoint
CREATE FUNCTION dav_tasks_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM dav_touch_task(OLD.owner_user_id, OLD.uid, true);
  ELSE
    PERFORM dav_touch_task(NEW.owner_user_id, NEW.uid, false);
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER dav_tasks AFTER INSERT OR DELETE ON tasks FOR EACH ROW EXECUTE FUNCTION dav_tasks_changed();--> statement-breakpoint
CREATE TRIGGER dav_tasks_update AFTER UPDATE ON tasks FOR EACH ROW
  WHEN ((OLD.title, OLD.notes, OLD.priority, OLD.due_date, OLD.due_time, OLD.tz, OLD.rrule, OLD.completed_at, OLD.project_id, OLD.parent_id)
    IS DISTINCT FROM (NEW.title, NEW.notes, NEW.priority, NEW.due_date, NEW.due_time, NEW.tz, NEW.rrule, NEW.completed_at, NEW.project_id, NEW.parent_id))
  EXECUTE FUNCTION dav_tasks_changed();--> statement-breakpoint
-- Tags, and project or tag names, are the task's CATEGORIES.
CREATE FUNCTION dav_task_tags_changed() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  tid uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN tid := OLD.task_id; ELSE tid := NEW.task_id; END IF;
  PERFORM dav_touch_task(t.owner_user_id, t.uid, false) FROM tasks t WHERE t.id = tid;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER dav_task_tags AFTER INSERT OR DELETE ON task_tags FOR EACH ROW EXECUTE FUNCTION dav_task_tags_changed();--> statement-breakpoint
CREATE FUNCTION dav_names_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'projects' THEN
    PERFORM dav_touch_task(t.owner_user_id, t.uid, false) FROM tasks t WHERE t.project_id = NEW.id;
  ELSE
    PERFORM dav_touch_task(t.owner_user_id, t.uid, false) FROM tasks t JOIN task_tags tt ON tt.task_id = t.id WHERE tt.tag_id = NEW.id;
  END IF;
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER dav_project_names AFTER UPDATE OF name ON projects FOR EACH ROW WHEN (OLD.name IS DISTINCT FROM NEW.name) EXECUTE FUNCTION dav_names_changed();--> statement-breakpoint
CREATE TRIGGER dav_tag_names AFTER UPDATE OF name ON tags FOR EACH ROW WHEN (OLD.name IS DISTINCT FROM NEW.name) EXECUTE FUNCTION dav_names_changed();--> statement-breakpoint
-- Every object served today gets its first ETag.
INSERT INTO dav_changes (calendar_id, uid) SELECT e.calendar_id, e.uid FROM events e JOIN calendars c ON c.id = e.calendar_id WHERE c.connection_id IS NULL;--> statement-breakpoint
INSERT INTO dav_task_changes (user_id, uid) SELECT owner_user_id, uid FROM tasks;
