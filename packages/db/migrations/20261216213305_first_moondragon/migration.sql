CREATE TABLE "tactic" (
	"id" text PRIMARY KEY,
	"map_id" text NOT NULL,
	"name" text NOT NULL,
	"side" text DEFAULT 'any' NOT NULL,
	"created_by_id" text,
	"description" text NOT NULL,
	"drawings" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tactic_grenade_lineup" (
	"tactic_id" text,
	"grenade_lineup_id" text,
	CONSTRAINT "tactic_grenade_lineup_pkey" PRIMARY KEY("tactic_id","grenade_lineup_id")
);
--> statement-breakpoint
CREATE INDEX "tactic_mapId_idx" ON "tactic" ("map_id");--> statement-breakpoint
CREATE INDEX "tactic_createdById_idx" ON "tactic" ("created_by_id");--> statement-breakpoint
CREATE INDEX "tactic_grenade_lineup_grenadeLineupId_idx" ON "tactic_grenade_lineup" ("grenade_lineup_id");--> statement-breakpoint
ALTER TABLE "tactic" ADD CONSTRAINT "tactic_map_id_map_id_fkey" FOREIGN KEY ("map_id") REFERENCES "map"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tactic" ADD CONSTRAINT "tactic_created_by_id_user_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "tactic_grenade_lineup" ADD CONSTRAINT "tactic_grenade_lineup_tactic_id_tactic_id_fkey" FOREIGN KEY ("tactic_id") REFERENCES "tactic"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tactic_grenade_lineup" ADD CONSTRAINT "tactic_grenade_lineup_grenade_lineup_id_grenade_lineup_id_fkey" FOREIGN KEY ("grenade_lineup_id") REFERENCES "grenade_lineup"("id") ON DELETE CASCADE;