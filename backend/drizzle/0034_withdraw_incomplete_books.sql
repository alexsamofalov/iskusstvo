-- Books whose file is not the book (found 2026-12-28): off the site, kept. Clearing
-- withdrawn_reason brings one back. Only books not withdrawn already are touched.
UPDATE "books" SET "withdrawn_reason" = 'A contents page only: the file holds a title or contents page, not the text'
WHERE "withdrawn_reason" IS NULL AND "slug" IN (
  'adrift-in-the-pacific-wikisource-en:Adrift in the Pacific',
  'buddenbrooks-wikisource-en:Buddenbrooks',
  'la-galatea-wikisource-en:La Galatea',
  'remembrance-of-things-past-wikisource-en:Remembrance of Things Past',
  'the-poison-tree-wikisource-en:The Poison Tree',
  'dombey-and-son-wikisource-en:Dombey and Son (1848)'
);
--> statement-breakpoint
UPDATE "books" SET "withdrawn_reason" = 'Part of the text only: the file stops early'
WHERE "withdrawn_reason" IS NULL AND "slug" IN (
  'chapter-1-wikisource-en:The Knights of the Cross/Volume 1/Chapter 1',
  'the-social-cancer-wikisource-en:The Social Cancer',
  'consuelo-wikisource-en:Consuelo'
);
--> statement-breakpoint
UPDATE "books" SET "withdrawn_reason" = 'An index of links to other books, not a book'
WHERE "withdrawn_reason" IS NULL AND "slug" IN (
  'the-complete-project-gutenberg-works-of-jane-austen-gutenberg-31100',
  'index-of-the-project-gutenberg-works-of-robert-louis-stevenson-gutenberg-58181',
  'the-works-of-george-meredith-a-linked-index-to-the-project-gutenberg-e-gutenberg-28823'
);
