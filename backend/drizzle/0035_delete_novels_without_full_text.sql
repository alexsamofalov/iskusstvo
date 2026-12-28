-- The 9 novels whose only book was withdrawn in 0034 and that have no complete English text
-- to import (2026-12-28): 6 with only a Wikisource stub (no public-domain whole text found),
-- and 3 Gutenberg indexes of links that were never novels. Deleted with their books and the
-- books' file rows; the stored files are left to the store (best effort, as uploads are).
-- A later scrape with force=1 could bring them back.
CREATE TEMP TABLE "gone_novels" ON COMMIT DROP AS
  SELECT "id" FROM "novels" WHERE "slug" IN (
    'adrift-in-the-pacific-jules-verne',
    'bishbriksha-bankim-chandra-chatterjee',
    'buddenbrooks-thomas-mann',
    'consuelo-george-sand',
    'in-search-of-lost-time-marcel-proust',
    'la-galatea-miguel-de-cervantes',
    'the-complete-project-gutenberg-works-of-jane-austen-jane-austen',
    'index-of-the-project-gutenberg-works-of-robert-louis-stevens-robert-louis-stevenson',
    'the-works-of-george-meredith-a-linked-index-to-the-project-g-george-meredith'
  );
--> statement-breakpoint
-- Only withdrawn books that hold nothing but these novels.
CREATE TEMP TABLE "gone_books" ON COMMIT DROP AS
  SELECT b."id", b."document_id" FROM "books" b
  WHERE b."withdrawn_reason" IS NOT NULL
    AND EXISTS (SELECT 1 FROM "book_novels" bn WHERE bn."book_id" = b."id" AND bn."novel_id" IN (SELECT "id" FROM "gone_novels"))
    AND NOT EXISTS (SELECT 1 FROM "book_novels" bn WHERE bn."book_id" = b."id" AND bn."novel_id" NOT IN (SELECT "id" FROM "gone_novels"))
    AND NOT EXISTS (SELECT 1 FROM "book_poems" bp WHERE bp."book_id" = b."id");
--> statement-breakpoint
DELETE FROM "books" WHERE "id" IN (SELECT "id" FROM "gone_books");
--> statement-breakpoint
DELETE FROM "document_uploads" WHERE "id" IN (SELECT "document_id" FROM "gone_books")
  AND NOT EXISTS (SELECT 1 FROM "books" b WHERE b."document_id" = "document_uploads"."id");
--> statement-breakpoint
-- Marks on them: likes, favorites, collection items point at a work without a foreign key.
DELETE FROM "likes" WHERE "kind" = 'novel' AND "item_id" IN (SELECT "id" FROM "gone_novels");
--> statement-breakpoint
DELETE FROM "favorites" WHERE "kind" = 'novel' AND "item_id" IN (SELECT "id" FROM "gone_novels");
--> statement-breakpoint
DELETE FROM "collection_items" WHERE "kind" = 'novel' AND "item_id" IN (SELECT "id" FROM "gone_novels");
--> statement-breakpoint
-- A novel still in a book (none should be) can't be deleted: it stays.
DELETE FROM "novels" WHERE "id" IN (SELECT "id" FROM "gone_novels")
  AND NOT EXISTS (SELECT 1 FROM "book_novels" bn WHERE bn."novel_id" = "novels"."id");
