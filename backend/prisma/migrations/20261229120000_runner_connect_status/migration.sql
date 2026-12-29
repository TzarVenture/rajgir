-- CreateEnum
CREATE TYPE "RunnerFollowStatus" AS ENUM ('PENDING', 'ACCEPTED');

-- CreateEnum
CREATE TYPE "RunnerStatusKind" AS ENUM ('TEXT', 'IMAGE', 'VIDEO');

-- CreateEnum
CREATE TYPE "RunnerStatusState" AS ENUM ('VISIBLE', 'DELETED', 'REMOVED');

-- CreateTable
CREATE TABLE "runner_follows" (
    "follower_id" UUID NOT NULL,
    "following_id" UUID NOT NULL,
    "status" "RunnerFollowStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accepted_at" TIMESTAMPTZ(3),

    CONSTRAINT "runner_follows_pkey" PRIMARY KEY ("follower_id","following_id")
);

-- CreateTable
CREATE TABLE "runner_statuses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "author_id" UUID NOT NULL,
    "kind" "RunnerStatusKind" NOT NULL,
    "body" VARCHAR(500) NOT NULL DEFAULT '',
    "background" VARCHAR(16),
    "media_key" VARCHAR(200),
    "width" INTEGER,
    "height" INTEGER,
    "state" "RunnerStatusState" NOT NULL DEFAULT 'VISIBLE',
    "edited_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "runner_statuses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "runner_status_views" (
    "status_id" UUID NOT NULL,
    "viewer_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "runner_status_views_pkey" PRIMARY KEY ("status_id","viewer_id")
);

-- CreateTable
CREATE TABLE "runner_status_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "status_id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "reason" VARCHAR(32) NOT NULL,
    "details" VARCHAR(500),
    "status" "FeedReportStatus" NOT NULL DEFAULT 'PENDING',
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "runner_status_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "runner_follows_following_id_status_created_at_idx" ON "runner_follows"("following_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "runner_follows_follower_id_status_created_at_idx" ON "runner_follows"("follower_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "runner_statuses_author_id_state_expires_at_idx" ON "runner_statuses"("author_id", "state", "expires_at");

-- CreateIndex
CREATE INDEX "runner_statuses_expires_at_idx" ON "runner_statuses"("expires_at");

-- CreateIndex
CREATE INDEX "runner_status_views_viewer_id_idx" ON "runner_status_views"("viewer_id");

-- CreateIndex
CREATE INDEX "runner_status_reports_status_created_at_idx" ON "runner_status_reports"("status", "created_at");

-- CreateIndex
CREATE INDEX "runner_status_reports_reporter_id_idx" ON "runner_status_reports"("reporter_id");

-- CreateIndex
CREATE UNIQUE INDEX "runner_status_reports_status_id_reporter_id_key" ON "runner_status_reports"("status_id", "reporter_id");

-- AddForeignKey
ALTER TABLE "runner_follows" ADD CONSTRAINT "runner_follows_follower_id_fkey" FOREIGN KEY ("follower_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "runner_follows" ADD CONSTRAINT "runner_follows_following_id_fkey" FOREIGN KEY ("following_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "runner_statuses" ADD CONSTRAINT "runner_statuses_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "runner_status_views" ADD CONSTRAINT "runner_status_views_status_id_fkey" FOREIGN KEY ("status_id") REFERENCES "runner_statuses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "runner_status_views" ADD CONSTRAINT "runner_status_views_viewer_id_fkey" FOREIGN KEY ("viewer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "runner_status_reports" ADD CONSTRAINT "runner_status_reports_status_id_fkey" FOREIGN KEY ("status_id") REFERENCES "runner_statuses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "runner_status_reports" ADD CONSTRAINT "runner_status_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "runner_status_reports" ADD CONSTRAINT "runner_status_reports_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

