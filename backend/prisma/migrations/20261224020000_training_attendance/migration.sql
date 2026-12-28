-- Training attendance by GPS: a location for the community ground, weekly slots, sessions and attendance.

-- The ground's point and radius. One ground per community: the unique index already exists where this
-- history was applied as written; a database that lost it gets it back.
ALTER TABLE "community_grounds"
    ADD COLUMN "latitude" DOUBLE PRECISION,
    ADD COLUMN "longitude" DOUBLE PRECISION,
    ADD COLUMN "radius_m" INTEGER NOT NULL DEFAULT 150;

CREATE UNIQUE INDEX IF NOT EXISTS "community_grounds_community_id_key" ON "community_grounds"("community_id");

CREATE TABLE "training_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "community_id" UUID NOT NULL,
    "weekday" SMALLINT NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "training_schedules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "training_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "community_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "extra" BOOLEAN NOT NULL DEFAULT false,
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "training_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "training_attendance" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "session_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "marked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "distance_m" INTEGER,
    "accuracy_m" INTEGER,
    "recorded_by_id" UUID,
    "note" VARCHAR(200),
    "removed_at" TIMESTAMPTZ(6),

    CONSTRAINT "training_attendance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "training_schedules_community_id_weekday_start_time_key" ON "training_schedules"("community_id", "weekday", "start_time");
CREATE UNIQUE INDEX "training_sessions_community_id_starts_at_key" ON "training_sessions"("community_id", "starts_at");
CREATE UNIQUE INDEX "training_attendance_session_id_user_id_key" ON "training_attendance"("session_id", "user_id");
CREATE INDEX "training_attendance_user_id_idx" ON "training_attendance"("user_id");

ALTER TABLE "training_schedules" ADD CONSTRAINT "training_schedules_community_id_fkey" FOREIGN KEY ("community_id") REFERENCES "communities"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_community_id_fkey" FOREIGN KEY ("community_id") REFERENCES "communities"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_attendance" ADD CONSTRAINT "training_attendance_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "training_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_attendance" ADD CONSTRAINT "training_attendance_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reached only through the API, never through Supabase's public API.
ALTER TABLE "training_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_attendance" ENABLE ROW LEVEL SECURITY;
