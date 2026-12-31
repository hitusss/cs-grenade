ALTER TABLE "tactic" ALTER COLUMN "side" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_kind" CHECK ("kind" in ('mapLogo', 'radar', 'grenadeLineupImage', 'grenadeLineupVideo'));--> statement-breakpoint
ALTER TABLE "tactic" ADD CONSTRAINT "tactic_side" CHECK ("side" in ('any', 'ct', 't'));