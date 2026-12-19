ALTER TABLE "painting_keywords" ADD COLUMN "weight" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
-- Hand-written: each painting starts with its keyword's old global weight.
UPDATE "painting_keywords" SET "weight" = "keywords"."weight" FROM "keywords" WHERE "keywords"."id" = "painting_keywords"."keyword_id";--> statement-breakpoint
ALTER TABLE "keywords" DROP CONSTRAINT "keywords_weight_check";--> statement-breakpoint
ALTER TABLE "keywords" DROP COLUMN "weight";--> statement-breakpoint
ALTER TABLE "painting_keywords" ADD CONSTRAINT "painting_keywords_weight_check" CHECK ("painting_keywords"."weight" BETWEEN 1 AND 10);
