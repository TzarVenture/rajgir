-- Communities: member limit (default 100) with limit appeals, public/private visibility,
-- admin freeze, and soft delete. Additive only: existing rows keep their data and get
-- PUBLIC / 100 seats. A community already above 100 members keeps them, but no one new
-- can join until it is under its limit (or an admin raises the limit).

-- CreateEnum
CREATE TYPE "CommunityVisibility" AS ENUM ('PUBLIC', 'PRIVATE');

-- AlterTable
ALTER TABLE "communities"
    ADD COLUMN "visibility" "CommunityVisibility" NOT NULL DEFAULT 'PUBLIC',
    ADD COLUMN "max_members" INTEGER NOT NULL DEFAULT 100,
    ADD COLUMN "limit_appeal_requested" INTEGER,
    ADD COLUMN "limit_appeal_reason" VARCHAR(500),
    ADD COLUMN "limit_appeal_status" "QuotaAppealStatus" NOT NULL DEFAULT 'NONE',
    ADD COLUMN "limit_appeal_submitted_at" TIMESTAMPTZ(6),
    ADD COLUMN "limit_appeal_decided_at" TIMESTAMPTZ(6),
    ADD COLUMN "frozen_at" TIMESTAMPTZ(6),
    ADD COLUMN "frozen_reason" VARCHAR(300),
    ADD COLUMN "deleted_at" TIMESTAMPTZ(6);

ALTER TABLE "communities"
    ADD CONSTRAINT "communities_max_members_chk" CHECK ("max_members" BETWEEN 2 AND 1000),
    ADD CONSTRAINT "communities_limit_appeal_requested_chk" CHECK ("limit_appeal_requested" IS NULL OR "limit_appeal_requested" BETWEEN 2 AND 1000);

-- An organiser may own several communities (5 by default, more by appeal; see community_owner_quotas).
-- The API checks the limit under a row lock on the owner, so the old one-per-owner index goes.
DROP INDEX "communities_owner_id_key";

-- CreateIndex
CREATE INDEX "communities_owner_id_idx" ON "communities"("owner_id");
CREATE INDEX "communities_limit_appeal_status_idx" ON "communities"("limit_appeal_status");

-- Group roles and permissions (as in WhatsApp / Telegram groups): the owner can make members
-- admins (they answer join requests, remove members, edit the group info, moderate the chat),
-- and can set the group chat so only the owner and admins can send messages.
ALTER TYPE "CommunityMemberRole" ADD VALUE IF NOT EXISTS 'ADMIN';
ALTER TABLE "communities" ADD COLUMN "admins_only_post" BOOLEAN NOT NULL DEFAULT false;

-- Community count per organiser: 5 by default (no row = 5). An organiser appeals for more and an
-- admin approves (optionally a different number) or rejects, with a note the organiser sees.
CREATE TABLE "community_owner_quotas" (
    "user_id" UUID NOT NULL,
    "max_communities" INTEGER NOT NULL DEFAULT 5,
    "appeal_requested" INTEGER,
    "appeal_reason" VARCHAR(500),
    "appeal_status" "QuotaAppealStatus" NOT NULL DEFAULT 'NONE',
    "appeal_submitted_at" TIMESTAMPTZ(6),
    "appeal_decided_at" TIMESTAMPTZ(6),
    "appeal_decision_note" VARCHAR(300),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "community_owner_quotas_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "community_owner_quotas_max_chk" CHECK ("max_communities" BETWEEN 1 AND 50),
    CONSTRAINT "community_owner_quotas_requested_chk" CHECK ("appeal_requested" IS NULL OR "appeal_requested" BETWEEN 2 AND 50)
);

CREATE INDEX "community_owner_quotas_appeal_status_idx" ON "community_owner_quotas"("appeal_status");

ALTER TABLE "community_owner_quotas" ADD CONSTRAINT "community_owner_quotas_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
