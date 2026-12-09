CREATE TYPE "LateAppealStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'USED');

CREATE TABLE "runner_late_appeals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "email" VARCHAR(160) NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(20),
    "category_id" UUID NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "status" "LateAppealStatus" NOT NULL DEFAULT 'PENDING',
    "admin_note" VARCHAR(300),
    "expires_at" TIMESTAMPTZ(6),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "runner_late_appeals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "runner_late_appeals_email_category_id_status_idx" ON "runner_late_appeals"("email", "category_id", "status");
CREATE INDEX "runner_late_appeals_user_id_category_id_status_idx" ON "runner_late_appeals"("user_id", "category_id", "status");
CREATE INDEX "runner_late_appeals_status_created_at_idx" ON "runner_late_appeals"("status", "created_at");

ALTER TABLE "runner_late_appeals"
    ADD CONSTRAINT "runner_late_appeals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "runner_late_appeals"
    ADD CONSTRAINT "runner_late_appeals_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "race_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
