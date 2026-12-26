ALTER TABLE "invite" ADD COLUMN "secret_hash" text NOT NULL;--> statement-breakpoint
ALTER TABLE "invite" ADD CONSTRAINT "invite_secret_hash_key" UNIQUE("secret_hash");