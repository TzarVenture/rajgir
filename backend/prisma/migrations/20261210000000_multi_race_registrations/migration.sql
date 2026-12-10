-- Allow a runner (user_id) to hold multiple race registrations (one per race_category_id)
ALTER TABLE "runner_registrations" DROP CONSTRAINT IF EXISTS "runner_registrations_user_id_key";
DROP INDEX IF EXISTS "runner_registrations_user_id_key";

CREATE INDEX IF NOT EXISTS "runner_registrations_user_id_idx"
  ON "runner_registrations"("user_id");

CREATE UNIQUE INDEX IF NOT EXISTS "runner_registrations_user_id_race_category_id_key"
  ON "runner_registrations"("user_id", "race_category_id");
