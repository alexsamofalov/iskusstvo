-- Names are searched without their accents ("dvorak" finds Dvořák), and an artist's name also
-- by a near spelling ("dostoevsky" finds Dostoyevsky): catalog/salon/browse.ts.
CREATE EXTENSION IF NOT EXISTS unaccent;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;
