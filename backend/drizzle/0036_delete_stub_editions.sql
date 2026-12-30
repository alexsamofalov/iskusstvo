-- The 3 stub editions withdrawn in 0034 whose novels have a whole Gutenberg edition (Dombey
-- and Son, The Knights of the Cross, The Social Cancer): deleted with their file rows; the
-- novels stay. Stored files are left to the store, as in 0035.
CREATE TEMP TABLE "gone_stubs" ON COMMIT DROP AS
  SELECT "id", "document_id" FROM "books" WHERE "withdrawn_reason" IS NOT NULL AND "slug" IN (
    'dombey-and-son-wikisource-en:Dombey and Son (1848)',
    'chapter-1-wikisource-en:The Knights of the Cross/Volume 1/Chapter 1',
    'the-social-cancer-wikisource-en:The Social Cancer'
  );
--> statement-breakpoint
DELETE FROM "books" WHERE "id" IN (SELECT "id" FROM "gone_stubs");
--> statement-breakpoint
DELETE FROM "document_uploads" WHERE "id" IN (SELECT "document_id" FROM "gone_stubs")
  AND NOT EXISTS (SELECT 1 FROM "books" b WHERE b."document_id" = "document_uploads"."id");
