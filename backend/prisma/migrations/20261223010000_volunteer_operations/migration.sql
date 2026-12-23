-- Volunteer operations: course stations, shifts per race category, the volunteer <-> organisers thread,
-- version stamps for staff decisions, and which shift each check-in belongs to.
-- Additive only: no column is dropped or rewritten. The old volunteers.assigned_* / shift_* columns stay and are
-- now kept in step with the volunteer's next shift by the API.

-- volunteers
ALTER TABLE "volunteers"
  ADD COLUMN "withdrawn_at" TIMESTAMPTZ(6),
  ADD COLUMN "withdraw_reason" VARCHAR(300),
  ADD COLUMN "staff_last_read_at" TIMESTAMPTZ(6),
  ADD COLUMN "volunteer_last_read_at" TIMESTAMPTZ(6),
  ADD COLUMN "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- incidents
ALTER TABLE "incidents"
  ADD COLUMN "handled_by" VARCHAR(160),
  ADD COLUMN "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- volunteer_stations
CREATE TABLE "volunteer_stations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(64) NOT NULL,
    "role" VARCHAR(64) NOT NULL,
    "sector" VARCHAR(32),
    "km_mark" DOUBLE PRECISION,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "capacity" INTEGER NOT NULL DEFAULT 10,
    "notes" VARCHAR(300),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "volunteer_stations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "volunteer_stations_name_key" ON "volunteer_stations"("name");

-- volunteer_shifts
CREATE TABLE "volunteer_shifts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "volunteer_id" UUID NOT NULL,
    "station_id" UUID NOT NULL,
    "race_category_id" UUID,
    "role" VARCHAR(64) NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'ASSIGNED',
    "supervisor_name" VARCHAR(128),
    "supervisor_phone" VARCHAR(20),
    "instructions" VARCHAR(500),
    "status_reason" VARCHAR(300),
    "responded_at" TIMESTAMPTZ(6),
    "reminder_sent_at" TIMESTAMPTZ(6),
    "created_by" VARCHAR(160),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "volunteer_shifts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "volunteer_shifts_volunteer_id_starts_at_idx" ON "volunteer_shifts"("volunteer_id", "starts_at");
CREATE INDEX "volunteer_shifts_station_id_starts_at_idx" ON "volunteer_shifts"("station_id", "starts_at");
CREATE INDEX "volunteer_shifts_race_category_id_idx" ON "volunteer_shifts"("race_category_id");
CREATE INDEX "volunteer_shifts_status_starts_at_idx" ON "volunteer_shifts"("status", "starts_at");
ALTER TABLE "volunteer_shifts" ADD CONSTRAINT "volunteer_shifts_volunteer_id_fkey"
  FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "volunteer_shifts" ADD CONSTRAINT "volunteer_shifts_station_id_fkey"
  FOREIGN KEY ("station_id") REFERENCES "volunteer_stations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "volunteer_shifts" ADD CONSTRAINT "volunteer_shifts_race_category_id_fkey"
  FOREIGN KEY ("race_category_id") REFERENCES "race_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- volunteer_attendance
ALTER TABLE "volunteer_attendance"
  ADD COLUMN "shift_id" UUID,
  ADD COLUMN "distance_m" INTEGER,
  ADD COLUMN "recorded_by" VARCHAR(160),
  ADD COLUMN "note" VARCHAR(200),
  ADD COLUMN "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "volunteer_attendance_shift_id_idx" ON "volunteer_attendance"("shift_id");
ALTER TABLE "volunteer_attendance" ADD CONSTRAINT "volunteer_attendance_shift_id_fkey"
  FOREIGN KEY ("shift_id") REFERENCES "volunteer_shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- volunteer_messages
CREATE TABLE "volunteer_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "volunteer_id" UUID NOT NULL,
    "author_id" UUID,
    "author_role" VARCHAR(16) NOT NULL,
    "author_name" VARCHAR(160),
    "body" VARCHAR(2000) NOT NULL,
    "topic" VARCHAR(24) NOT NULL DEFAULT 'GENERAL',
    "ref_id" UUID,
    "internal" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "volunteer_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "volunteer_messages_volunteer_id_created_at_idx" ON "volunteer_messages"("volunteer_id", "created_at");
ALTER TABLE "volunteer_messages" ADD CONSTRAINT "volunteer_messages_volunteer_id_fkey"
  FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
