ALTER TABLE "map" ADD COLUMN "created_by_id" text;--> statement-breakpoint
ALTER TABLE "tactic" ALTER COLUMN "description" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX "map_createdById_idx" ON "map" ("created_by_id");--> statement-breakpoint
ALTER TABLE "map" ADD CONSTRAINT "map_created_by_id_user_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "user"("id") ON DELETE SET NULL;