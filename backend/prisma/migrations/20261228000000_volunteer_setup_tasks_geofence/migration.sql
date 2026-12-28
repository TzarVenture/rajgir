-- CreateTable: reusable volunteer supervisors
CREATE TABLE "volunteer_supervisors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(128) NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "email" VARCHAR(160),
    "sector" VARCHAR(32),
    "notes" VARCHAR(300),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "volunteer_supervisors_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "volunteer_supervisors_phone_key" ON "volunteer_supervisors"("phone");

-- CreateTable: reusable volunteer shift templates
CREATE TABLE "volunteer_shift_templates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(80) NOT NULL,
    "shift_date" VARCHAR(10),
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5) NOT NULL,
    "default_role" VARCHAR(64),
    "notes" VARCHAR(300),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "volunteer_shift_templates_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "volunteer_shift_templates_name_key" ON "volunteer_shift_templates"("name");

-- AlterTable: volunteer_attendance (method & accuracy)
ALTER TABLE "volunteer_attendance"
  ADD COLUMN IF NOT EXISTS "accuracy_m" INTEGER,
  ADD COLUMN IF NOT EXISTS "method" VARCHAR(16) NOT NULL DEFAULT 'GPS';

-- Earlier check-ins entered by the volunteer desk (a staff email and no phone location) were manual, not GPS.
UPDATE "volunteer_attendance" SET "method" = 'MANUAL'
WHERE "recorded_by" IS NOT NULL AND "latitude" IS NULL AND "method" = 'GPS';

-- AlterTable: volunteer_stations (maps link, check-in radius, default supervisor)
ALTER TABLE "volunteer_stations"
  ADD COLUMN IF NOT EXISTS "maps_link" VARCHAR(2000),
  ADD COLUMN IF NOT EXISTS "check_in_radius_m" INTEGER NOT NULL DEFAULT 200,
  ADD COLUMN IF NOT EXISTS "default_supervisor_id" UUID;

CREATE INDEX IF NOT EXISTS "volunteer_stations_default_supervisor_id_idx" ON "volunteer_stations"("default_supervisor_id");

ALTER TABLE "volunteer_stations"
  ADD CONSTRAINT "volunteer_stations_default_supervisor_id_fkey"
  FOREIGN KEY ("default_supervisor_id") REFERENCES "volunteer_supervisors"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable: volunteer_shifts (reusable supervisor & shift template links)
ALTER TABLE "volunteer_shifts"
  ADD COLUMN IF NOT EXISTS "shift_template_id" UUID,
  ADD COLUMN IF NOT EXISTS "supervisor_id" UUID;

CREATE INDEX IF NOT EXISTS "volunteer_shifts_supervisor_id_idx" ON "volunteer_shifts"("supervisor_id");
CREATE INDEX IF NOT EXISTS "volunteer_shifts_shift_template_id_idx" ON "volunteer_shifts"("shift_template_id");

ALTER TABLE "volunteer_shifts"
  ADD CONSTRAINT "volunteer_shifts_shift_template_id_fkey"
  FOREIGN KEY ("shift_template_id") REFERENCES "volunteer_shift_templates"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "volunteer_shifts"
  ADD CONSTRAINT "volunteer_shifts_supervisor_id_fkey"
  FOREIGN KEY ("supervisor_id") REFERENCES "volunteer_supervisors"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: volunteer_tasks
CREATE TABLE "volunteer_tasks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "priority" VARCHAR(16) NOT NULL DEFAULT 'MEDIUM',
    "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    "due_at" TIMESTAMPTZ(6),
    "volunteer_id" UUID,
    "station_id" UUID,
    "shift_id" UUID,
    "completed_at" TIMESTAMPTZ(6),
    "completed_by_role" VARCHAR(16),
    "completed_by_email" VARCHAR(160),
    "completion_note" VARCHAR(300),
    "created_by" VARCHAR(160),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "volunteer_tasks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "volunteer_tasks_volunteer_id_status_idx" ON "volunteer_tasks"("volunteer_id", "status");
CREATE INDEX "volunteer_tasks_station_id_status_idx" ON "volunteer_tasks"("station_id", "status");
CREATE INDEX "volunteer_tasks_shift_id_status_idx" ON "volunteer_tasks"("shift_id", "status");
CREATE INDEX "volunteer_tasks_status_due_at_idx" ON "volunteer_tasks"("status", "due_at");

ALTER TABLE "volunteer_tasks"
  ADD CONSTRAINT "volunteer_tasks_volunteer_id_fkey"
  FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "volunteer_tasks"
  ADD CONSTRAINT "volunteer_tasks_station_id_fkey"
  FOREIGN KEY ("station_id") REFERENCES "volunteer_stations"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "volunteer_tasks"
  ADD CONSTRAINT "volunteer_tasks_shift_id_fkey"
  FOREIGN KEY ("shift_id") REFERENCES "volunteer_shifts"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
