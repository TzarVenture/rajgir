-- Reports filed by any signed-in user against a tourism package (full CRUD).
CREATE TABLE IF NOT EXISTS "tourism_package_reports" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "package_id" UUID,
  "reporter_id" UUID NOT NULL,
  "category" VARCHAR(32) NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "snapshot_title" VARCHAR(120) NOT NULL DEFAULT '',
  "snapshot_partner_name" VARCHAR(128) NOT NULL DEFAULT '',
  "snapshot_price_inr" INTEGER NOT NULL DEFAULT 0,
  "snapshot_maps_url" VARCHAR(500),
  "status" VARCHAR(16) NOT NULL DEFAULT 'OPEN',
  "action" VARCHAR(24),
  "resolved_by" VARCHAR(255),
  "resolved_at" TIMESTAMPTZ(6),
  "resolution_note" VARCHAR(300),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "tourism_package_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tourism_package_reports_package_id_fkey"
    FOREIGN KEY ("package_id") REFERENCES "tourism_packages"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "tourism_package_reports_reporter_id_fkey"
    FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "tourism_package_reports_status_created_at_idx" ON "tourism_package_reports"("status", "created_at");
CREATE INDEX IF NOT EXISTS "tourism_package_reports_package_id_idx" ON "tourism_package_reports"("package_id");
CREATE INDEX IF NOT EXISTS "tourism_package_reports_reporter_id_idx" ON "tourism_package_reports"("reporter_id");
