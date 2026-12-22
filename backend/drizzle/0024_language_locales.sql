ALTER TABLE "languages" ADD COLUMN "is_locale" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Every language so far is a locale: only works add languages that are not.
UPDATE "languages" SET "is_locale" = true;
