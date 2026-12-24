-- Correct the two seeded values that disagreed with the site (only if nobody has changed them).
UPDATE "platform_settings" SET "value" = 'Rajgir Marathon 2027', "updated_at" = CURRENT_TIMESTAMP
  WHERE "key" = 'event_name' AND "value" = 'Rajgir Heritage Marathon 2027';
UPDATE "platform_settings" SET "value" = '2027-11-21', "updated_at" = CURRENT_TIMESTAMP
  WHERE "key" = 'race_date' AND "value" = '2027-02-14';

-- Event settings shown to runners.
INSERT INTO "platform_settings" ("key", "value", "category", "description", "updated_at") VALUES
  ('event_name', 'Rajgir Marathon 2027', 'EVENT', 'Event name shown to runners', CURRENT_TIMESTAMP),
  ('race_date', '2027-11-21', 'EVENT', 'Race day (YYYY-MM-DD). The website and API still use their own configured date', CURRENT_TIMESTAMP),
  ('expo_venue', 'Kund Ground, Rajgir', 'EVENT', 'Where the expo and bib collection are held', CURRENT_TIMESTAMP),
  ('expo_day1_date', '2027-11-19', 'EVENT', 'First expo day (YYYY-MM-DD)', CURRENT_TIMESTAMP),
  ('expo_day1_hours', '10:00 AM - 8:00 PM', 'EVENT', 'Opening hours on the first expo day', CURRENT_TIMESTAMP),
  ('expo_day2_date', '2027-11-20', 'EVENT', 'Second expo day (YYYY-MM-DD)', CURRENT_TIMESTAMP),
  ('expo_day2_hours', '10:00 AM - 6:00 PM', 'EVENT', 'Opening hours on the second expo day', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
