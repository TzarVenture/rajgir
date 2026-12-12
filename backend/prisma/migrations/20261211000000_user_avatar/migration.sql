-- Profile photo: the object key in the public R2 bucket (nullable; no photo is the normal case).
ALTER TABLE "users" ADD COLUMN "avatar_key" VARCHAR(160);
