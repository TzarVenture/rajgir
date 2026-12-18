-- Community ground: where a community runs (training ground, park, track). One per community.
-- New table only; nothing existing changes. Existing communities simply start without a ground,
-- and their owner is prompted to add one. Deleting a community row removes its ground.

-- CreateTable
CREATE TABLE "community_grounds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "community_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "area" VARCHAR(120),
    "map_url" VARCHAR(500),
    "schedule" VARCHAR(80),
    "meeting_note" VARCHAR(200),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "community_grounds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "community_grounds_community_id_key" ON "community_grounds"("community_id");

-- AddForeignKey
ALTER TABLE "community_grounds" ADD CONSTRAINT "community_grounds_community_id_fkey" FOREIGN KEY ("community_id") REFERENCES "communities"("id") ON DELETE CASCADE ON UPDATE CASCADE;
