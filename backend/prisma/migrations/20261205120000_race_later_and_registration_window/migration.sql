-- Choose-your-race-later and registration windows. Additive only: no existing column or row changes,
-- so code deployed before this migration keeps working against the migrated database.

-- Registration window per race category (null = no limit on that side).
-- AlterTable
ALTER TABLE "race_categories" ADD COLUMN     "registration_closes_at" TIMESTAMPTZ(6),
ADD COLUMN     "registration_opens_at" TIMESTAMPTZ(6);

-- Runners who saved their details but have not chosen a race yet (see RunnerDraft in schema.prisma).
-- CreateTable
CREATE TABLE "runner_drafts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "gender" VARCHAR(16) NOT NULL,
    "bib_name" VARCHAR(20) NOT NULL,
    "blood_group" VARCHAR(8) NOT NULL,
    "tshirt_size" VARCHAR(8) NOT NULL,
    "emergency_name" VARCHAR(64) NOT NULL,
    "emergency_relation" VARCHAR(32) NOT NULL,
    "emergency_phone" VARCHAR(15) NOT NULL,
    "medical_notes" TEXT,
    "city" VARCHAR(64) NOT NULL,
    "state" VARCHAR(64) NOT NULL,
    "pincode" VARCHAR(10) NOT NULL,
    "country" VARCHAR(32) DEFAULT 'India',
    "running_club" VARCHAR(64),
    "waiver_agreed" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "runner_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "runner_drafts_user_id_key" ON "runner_drafts"("user_id");

-- AddForeignKey
ALTER TABLE "runner_drafts" ADD CONSTRAINT "runner_drafts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

