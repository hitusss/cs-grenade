CREATE TABLE "media" (
	"id" text PRIMARY KEY,
	"kind" text NOT NULL,
	"uploaded_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"attached_at" timestamp
);
--> statement-breakpoint
CREATE INDEX "media_unattached_idx" ON "media" ("created_at") WHERE "attached_at" is null;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_uploaded_by_id_user_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "user"("id") ON DELETE SET NULL;