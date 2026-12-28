-- The attendance time frame of each weekly slot and session. The defaults match the earlier fixed rule.
ALTER TABLE "training_schedules"
  ADD COLUMN "opens_before_min" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN "closes_before_end_min" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "training_sessions"
  ADD COLUMN "opens_before_min" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN "closes_before_end_min" INTEGER NOT NULL DEFAULT 0;
