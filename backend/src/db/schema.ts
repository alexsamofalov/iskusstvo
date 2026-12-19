import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const imageUploadStatus = pgEnum('image_upload_status', [
  'pending',
  'processing',
  'ready',
  'failed',
]);

/**
 * One row per imported original image.
 * Image columns hold S3 object keys (not URLs) so the endpoint/CDN can change freely.
 */
export const imageUploads = pgTable(
  'image_uploads',
  {
    // uuidv7() is native in PostgreSQL 18: time-ordered, index-friendly.
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Normalized source URL; unique → the same original is never downloaded twice. */
    originalUrl: text('original_url').notNull(),
    dateAdd: timestamp('date_add', { withTimezone: true })
      .notNull()
      .defaultNow(),
    status: imageUploadStatus('status').notNull().default('pending'),
    error: text('error'),
    width: integer('width'),
    height: integer('height'),
    ratio: doublePrecision('ratio'),
    /** #rrggbb: background shown while the image loads. */
    dominantColor: text('dominant_color'),
    /** ThumbHash, base64: tiny blurred preview the browser renders instantly. */
    placeholder: text('placeholder'),
    /** SHA-256 (hex) of the original bytes: the same picture behind two URLs is stored once. */
    contentSha256: text('content_sha256'),
    /** Set when this URL turned out to serve the same bytes as another image; keys are shared. */
    duplicateOf: uuid('duplicate_of').references(
      (): AnyPgColumn => imageUploads.id,
    ),
    /** Untouched original bytes (private). */
    rawImage: text('raw_image'),
    /** AVIF, up to 2560px. */
    image: text('image'),
    /** JPEG 1200×630 for Open Graph / social cards. */
    imageSocial: text('image_social'),
    /** AVIF, 800px wide. */
    desktopThumb: text('desktop_thumb'),
    /** AVIF, 480px wide. */
    mobileThumb: text('mobile_thumb'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex('image_uploads_original_url_key').on(t.originalUrl),
    // One "real" image per content hash; aliases (duplicate_of set) share it.
    uniqueIndex('image_uploads_content_sha256_key')
      .on(t.contentSha256)
      .where(sql`${t.duplicateOf} IS NULL`),
    // Listing newest first and the keyset cursor (date_add, id). Ascending on purpose:
    // scanned backward it matches ORDER BY … DESC (NULLS FIRST) exactly.
    index('image_uploads_date_add_id_idx').on(t.dateAdd, t.id),
    // The stale sweep only looks at unfinished rows: a small partial index.
    index('image_uploads_unfinished_updated_at_idx')
      .on(t.updatedAt)
      .where(sql`${t.status} IN ('pending', 'processing')`),
  ],
);

export type ImageUpload = typeof imageUploads.$inferSelect;
export type ImageUploadStatus = (typeof imageUploadStatus.enumValues)[number];

// The catalog lives in its own file; re-exported so drizzle-kit and the db client see one schema.
export * from './catalog.schema.js';
