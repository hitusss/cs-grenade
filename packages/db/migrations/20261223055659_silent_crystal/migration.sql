ALTER TABLE "grenade_lineup" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "map" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tactic" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;