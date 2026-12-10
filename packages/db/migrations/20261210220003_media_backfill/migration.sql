-- Maps saved before media were recorded keep their logos and Radars.
INSERT INTO "media" ("id", "kind", "created_at", "attached_at")
SELECT "logo_media_id", 'mapLogo', "created_at", now() FROM "map"
UNION ALL
SELECT "image_media_id", 'radar', "created_at", now() FROM "radar"
ON CONFLICT ("id") DO NOTHING;
