-- An organiser may own several live communities (5 unless raised). A rule added outside this history
-- allowed only one; the app's own limit is enforced in CommunitiesService.
DROP INDEX IF EXISTS "communities_owner_live_key";
CREATE INDEX IF NOT EXISTS "communities_owner_id_idx" ON "communities"("owner_id");
