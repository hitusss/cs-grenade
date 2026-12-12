CREATE TABLE "grenade_lineup" (
	"id" text PRIMARY KEY,
	"landing_spot_id" text NOT NULL,
	"name" text NOT NULL,
	"grenade" text NOT NULL,
	"side" text NOT NULL,
	"throw_radar_id" text NOT NULL,
	"throw_x" double precision NOT NULL,
	"throw_y" double precision NOT NULL,
	"mouse_button" text NOT NULL,
	"jump_throw" boolean NOT NULL,
	"movement" text NOT NULL,
	"other_movement" text,
	"air_time" double precision,
	"description" text,
	"video_media_id" text,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "grenade_lineup_grenade" CHECK ("grenade" in ('smoke', 'flash', 'molotov', 'he')),
	CONSTRAINT "grenade_lineup_side" CHECK ("side" in ('any', 'ct', 't')),
	CONSTRAINT "grenade_lineup_mouse_button" CHECK ("mouse_button" in ('left', 'right', 'both')),
	CONSTRAINT "grenade_lineup_movement" CHECK ("movement" in ('standing', 'crouching', 'walking', 'running', 'other')),
	CONSTRAINT "grenade_lineup_other_movement" CHECK (("movement" = 'other') = ("other_movement" is not null)),
	CONSTRAINT "grenade_lineup_throw_x_on_radar" CHECK ("throw_x" between 0 and 1),
	CONSTRAINT "grenade_lineup_throw_y_on_radar" CHECK ("throw_y" between 0 and 1)
);
--> statement-breakpoint
CREATE TABLE "grenade_lineup_image" (
	"media_id" text PRIMARY KEY,
	"grenade_lineup_id" text NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "landing_spot" (
	"id" text PRIMARY KEY,
	"radar_id" text NOT NULL,
	"name" text NOT NULL,
	"x" double precision NOT NULL,
	"y" double precision NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "landing_spot_x_on_radar" CHECK ("x" between 0 and 1),
	CONSTRAINT "landing_spot_y_on_radar" CHECK ("y" between 0 and 1)
);
--> statement-breakpoint
CREATE INDEX "grenade_lineup_landingSpotId_idx" ON "grenade_lineup" ("landing_spot_id");--> statement-breakpoint
CREATE INDEX "grenade_lineup_throwRadarId_idx" ON "grenade_lineup" ("throw_radar_id");--> statement-breakpoint
CREATE INDEX "grenade_lineup_image_grenadeLineupId_idx" ON "grenade_lineup_image" ("grenade_lineup_id");--> statement-breakpoint
CREATE INDEX "landing_spot_radarId_idx" ON "landing_spot" ("radar_id");--> statement-breakpoint
ALTER TABLE "grenade_lineup" ADD CONSTRAINT "grenade_lineup_landing_spot_id_landing_spot_id_fkey" FOREIGN KEY ("landing_spot_id") REFERENCES "landing_spot"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "grenade_lineup" ADD CONSTRAINT "grenade_lineup_throw_radar_id_radar_id_fkey" FOREIGN KEY ("throw_radar_id") REFERENCES "radar"("id");--> statement-breakpoint
ALTER TABLE "grenade_lineup" ADD CONSTRAINT "grenade_lineup_video_media_id_media_id_fkey" FOREIGN KEY ("video_media_id") REFERENCES "media"("id");--> statement-breakpoint
ALTER TABLE "grenade_lineup" ADD CONSTRAINT "grenade_lineup_created_by_id_user_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "grenade_lineup_image" ADD CONSTRAINT "grenade_lineup_image_media_id_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "media"("id");--> statement-breakpoint
ALTER TABLE "grenade_lineup_image" ADD CONSTRAINT "grenade_lineup_image_grenade_lineup_id_grenade_lineup_id_fkey" FOREIGN KEY ("grenade_lineup_id") REFERENCES "grenade_lineup"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "landing_spot" ADD CONSTRAINT "landing_spot_radar_id_radar_id_fkey" FOREIGN KEY ("radar_id") REFERENCES "radar"("id") ON DELETE CASCADE;