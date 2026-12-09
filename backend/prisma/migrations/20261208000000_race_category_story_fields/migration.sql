ALTER TABLE "race_categories"
  ADD COLUMN IF NOT EXISTS "description" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "terrain" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "perks" JSONB DEFAULT '[]'::jsonb;

-- Backfill existing categories so they keep their rich copy in the database
UPDATE "race_categories"
SET
  "description" = COALESCE("description", CASE
    WHEN "distance" = '42.2 KM' THEN 'The complete historic circuit through Rajgir''s five sacred hills and ancient Magadha fortifications.'
    WHEN "distance" = '21.1 KM' THEN 'A fast, scenic route connecting Vishwa Shanti Stupa and the ancient 2,500-year Cyclopean Wall.'
    WHEN "distance" = '10 KM' THEN 'A high-energy competitive run through pristine forested trails and revered valley heritage sites.'
    WHEN "distance" = '5 KM' THEN 'A celebration of health, culture, and community for runners, youth, and families of all levels.'
    WHEN "distance" IN ('3 KM', '2 KM') THEN 'A joyful, untimed run for young runners and their families. Come as a team and finish together.'
    ELSE "title" || ': ' || "distance" || ' through Rajgir''s scenic heritage circuit.'
  END),
  "terrain" = COALESCE("terrain", CASE
    WHEN "distance" = '42.2 KM' THEN 'Rolling valley & hill roads'
    WHEN "distance" = '21.1 KM' THEN 'Gentle incline circuit'
    WHEN "distance" = '10 KM' THEN 'Scenic forest foothills'
    WHEN "distance" = '5 KM' THEN 'Flat & fast scenic circuit'
    WHEN "distance" IN ('3 KM', '2 KM') THEN 'Short, flat family route'
    ELSE 'Rajgir heritage circuit'
  END),
  "perks" = CASE
    WHEN "perks" IS NOT NULL AND jsonb_array_length("perks") > 0 THEN "perks"
    WHEN "distance" = '42.2 KM' THEN '["RFID bib timing chip & live SMS splits", "Technical dry-fit running jersey", "Commemorative alloy finisher medal"]'::jsonb
    WHEN "distance" = '21.1 KM' THEN '["RFID bib timing chip with split mats", "Technical dry-fit running jersey", "Bespoke Stupa finisher medal"]'::jsonb
    WHEN "distance" = '10 KM' THEN '["RFID bib timing chip & finish timing", "Exclusive finisher souvenir medal", "Dry-fit technical running tee"]'::jsonb
    WHEN "distance" = '5 KM' THEN '["Commemorative heritage finisher souvenir", "Official Rajgir Marathon event T-shirt", "Hydration & energy refreshments"]'::jsonb
    WHEN "distance" IN ('3 KM', '2 KM') THEN '["Untimed, relaxed pace", "Run together as a family", "Event T-shirt and fun-run medal"]'::jsonb
    WHEN "is_timed" THEN '["RFID bib timing chip & finish timing", "Official Rajgir Marathon event T-shirt", "Commemorative finisher medal"]'::jsonb
    ELSE '["Official Rajgir Marathon event T-shirt", "Commemorative finisher souvenir", "Hydration & energy refreshments"]'::jsonb
  END;
