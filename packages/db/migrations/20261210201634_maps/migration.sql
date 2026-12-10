CREATE TABLE "map" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"logo_media_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "radar" (
	"id" text PRIMARY KEY,
	"map_id" text NOT NULL,
	"name" text NOT NULL,
	"image_media_id" text NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "map_name_unique" ON "map" (lower("name"));--> statement-breakpoint
CREATE INDEX "radar_mapId_idx" ON "radar" ("map_id");--> statement-breakpoint
ALTER TABLE "radar" ADD CONSTRAINT "radar_map_id_map_id_fkey" FOREIGN KEY ("map_id") REFERENCES "map"("id") ON DELETE CASCADE;