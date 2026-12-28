-- A deleted weekly date is kept, marked, so the weekly schedule does not create it again.
ALTER TABLE "training_sessions" ADD COLUMN "deleted_at" TIMESTAMPTZ(6);
