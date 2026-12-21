-- Volunteer rejection + re-appeal history, so re-appeals can be listed in the admin Appeals section.
-- Additive only: nullable columns plus a counter that defaults to 0 for existing rows.
ALTER TABLE "volunteers"
  ADD COLUMN "rejected_at" TIMESTAMPTZ(6),
  ADD COLUMN "rejection_note" VARCHAR(300),
  ADD COLUMN "reappeal_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "reappealed_at" TIMESTAMPTZ(6),
  ADD COLUMN "reappeal_reason" VARCHAR(500);

CREATE INDEX "volunteers_reappeal_count_status_idx" ON "volunteers"("reappeal_count", "status");
