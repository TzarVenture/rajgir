-- Volunteer attendance register: deletable stations that keep history, forgotten check-out handling,
-- attendance correction requests, and per-volunteer task completion. Safe to run once on live data;
-- nothing is deleted.

-- Stations: soft delete. The name stays unique among stations that are not deleted (checked by the API),
-- so a deleted station's name can be used again.
ALTER TABLE "volunteer_stations" ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMPTZ(6);
DROP INDEX IF EXISTS "volunteer_stations_name_key";
CREATE INDEX IF NOT EXISTS "volunteer_stations_name_idx" ON "volunteer_stations"("name");
CREATE INDEX IF NOT EXISTS "volunteer_stations_deleted_at_idx" ON "volunteer_stations"("deleted_at");

-- Attendance: check-out reminder and automatic check-out at the shift end.
ALTER TABLE "volunteer_attendance"
  ADD COLUMN IF NOT EXISTS "checkout_reminder_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "auto_checked_out" BOOLEAN NOT NULL DEFAULT false;

-- Attendance correction requests from volunteers.
CREATE TABLE IF NOT EXISTS "volunteer_attendance_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "volunteer_id" UUID NOT NULL,
    "shift_id" UUID,
    "attendance_id" UUID,
    "kind" VARCHAR(20) NOT NULL,
    "station" VARCHAR(64),
    "requested_check_in" TIMESTAMPTZ(6) NOT NULL,
    "requested_check_out" TIMESTAMPTZ(6) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "status" VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    "decided_by" VARCHAR(160),
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "volunteer_attendance_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "volunteer_attendance_requests_status_created_at_idx" ON "volunteer_attendance_requests"("status", "created_at");
CREATE INDEX IF NOT EXISTS "volunteer_attendance_requests_volunteer_id_created_at_idx" ON "volunteer_attendance_requests"("volunteer_id", "created_at");

-- Per-volunteer task completion.
CREATE TABLE IF NOT EXISTS "volunteer_task_completions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "task_id" UUID NOT NULL,
    "volunteer_id" UUID NOT NULL,
    "by_role" VARCHAR(16) NOT NULL,
    "by_email" VARCHAR(160),
    "note" VARCHAR(300),
    "completed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "volunteer_task_completions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "volunteer_task_completions_task_id_volunteer_id_key" ON "volunteer_task_completions"("task_id", "volunteer_id");
CREATE INDEX IF NOT EXISTS "volunteer_task_completions_volunteer_id_idx" ON "volunteer_task_completions"("volunteer_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'volunteer_attendance_requests_volunteer_id_fkey') THEN
    ALTER TABLE "volunteer_attendance_requests" ADD CONSTRAINT "volunteer_attendance_requests_volunteer_id_fkey"
      FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'volunteer_attendance_requests_shift_id_fkey') THEN
    ALTER TABLE "volunteer_attendance_requests" ADD CONSTRAINT "volunteer_attendance_requests_shift_id_fkey"
      FOREIGN KEY ("shift_id") REFERENCES "volunteer_shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'volunteer_attendance_requests_attendance_id_fkey') THEN
    ALTER TABLE "volunteer_attendance_requests" ADD CONSTRAINT "volunteer_attendance_requests_attendance_id_fkey"
      FOREIGN KEY ("attendance_id") REFERENCES "volunteer_attendance"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'volunteer_task_completions_task_id_fkey') THEN
    ALTER TABLE "volunteer_task_completions" ADD CONSTRAINT "volunteer_task_completions_task_id_fkey"
      FOREIGN KEY ("task_id") REFERENCES "volunteer_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'volunteer_task_completions_volunteer_id_fkey') THEN
    ALTER TABLE "volunteer_task_completions" ADD CONSTRAINT "volunteer_task_completions_volunteer_id_fkey"
      FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Tasks already marked done for one volunteer keep that "done" as their completion.
INSERT INTO "volunteer_task_completions" ("task_id", "volunteer_id", "by_role", "by_email", "note", "completed_at")
SELECT t."id", t."volunteer_id", COALESCE(t."completed_by_role", 'ADMIN'), t."completed_by_email", t."completion_note", COALESCE(t."completed_at", t."updated_at")
FROM "volunteer_tasks" t
WHERE t."status" = 'DONE' AND t."volunteer_id" IS NOT NULL
ON CONFLICT ("task_id", "volunteer_id") DO NOTHING;
