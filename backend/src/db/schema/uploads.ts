import { sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
  type PgColumnBuilderBase,
} from 'drizzle-orm/pg-core';

/** Imported files: images, mp3s, book files. Columns hold S3 keys, never URLs. */

/**
 * The columns every upload table has: a time-ordered id, the normalized source URL (unique, so
 * a file is never downloaded twice), when it was added, its processing state and last error,
 * and the SHA-256 of its bytes. `status` is each table's own enum.
 */
export const uploadColumns = <S extends PgColumnBuilderBase>(status: S) => ({
  // uuidv7() is native in PostgreSQL 18: time-ordered, index-friendly.
  id: uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`),
  originalUrl: text('original_url').notNull(),
  dateAdd: timestamp('date_add', { withTimezone: true }).notNull().defaultNow(),
  status,
  error: text('error'),
  /** SHA-256 (hex) of the bytes. */
  contentSha256: text('content_sha256'),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/**
 * Reuse terms of a source file: only public domain or CC0 is imported by scrapers. Null for a
 * file a person uploaded or attached by hand.
 */
export const rightsColumns = () => ({
  license: text('license').$type<ImageLicense>(),
  /** Who to credit, as the source gives it ("The Metropolitan Museum of Art"). */
  credit: text('credit'),
  /** The source's page for the file, for people (not the file). */
  sourcePageUrl: text('source_page_url'),
});

/** A file stored as it is (mp3, pdf, epub): its size and its public S3 key, not a URL. */
export const storedFileColumns = () => ({
  sizeBytes: integer('size_bytes'),
  file: text('file'),
});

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
    ...uploadColumns(imageUploadStatus('status').notNull().default('pending')),
    width: integer('width'),
    height: integer('height'),
    ratio: doublePrecision('ratio'),
    /** #rrggbb: background shown while the image loads. */
    dominantColor: text('dominant_color'),
    /** ThumbHash, base64: tiny blurred preview the browser renders instantly. */
    placeholder: text('placeholder'),
    // contentSha256: the same picture behind two URLs is stored once (index below).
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
    ...rightsColumns(),
  },
  (t) => [
    check('image_uploads_license_check', sql`${t.license} IN ('pd', 'cc0')`),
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

export const IMAGE_LICENSES = ['pd', 'cc0'] as const;
/** pd: public domain; cc0: dedicated to the public domain (CC0 1.0). Images, audio and books alike. */
export type ImageLicense = (typeof IMAGE_LICENSES)[number];

export type ImageUpload = typeof imageUploads.$inferSelect;
export type ImageUploadStatus = (typeof imageUploadStatus.enumValues)[number];

export const audioUploadStatus = pgEnum('audio_upload_status', [
  'pending',
  'processing',
  'ready',
  'failed',
]);

/**
 * One row per imported mp3. The file is served as it is (no transcoding), from a public,
 * content-versioned key.
 */
export const audioUploads = pgTable(
  'audio_uploads',
  {
    ...uploadColumns(audioUploadStatus('status').notNull().default('pending')),
    ...storedFileColumns(),
    durationMs: integer('duration_ms'),
    /** Bits per second (the average, for a variable bitrate). */
    bitrate: integer('bitrate'),
    sampleRate: integer('sample_rate'),
    channels: smallint('channels'),
    ...rightsColumns(),
    // file: the public mp3, `audio/{id}/track.{version}.mp3`.
  },
  (t) => [
    check('audio_uploads_license_check', sql`${t.license} IN ('pd', 'cc0')`),
    uniqueIndex('audio_uploads_original_url_key').on(t.originalUrl),
  ],
);

export type AudioUpload = typeof audioUploads.$inferSelect;

export const documentUploadStatus = pgEnum('document_upload_status', [
  'pending',
  'processing',
  'ready',
  'failed',
]);
export const documentFormat = pgEnum('document_format', ['pdf', 'epub']);

/**
 * One row per imported book file (pdf or epub), served as it is from a public,
 * content-versioned key.
 */
export const documentUploads = pgTable(
  'document_uploads',
  {
    ...uploadColumns(
      documentUploadStatus('status').notNull().default('pending'),
    ),
    ...storedFileColumns(),
    /** Detected from the bytes, not from the name or the Content-Type. */
    format: documentFormat('format'),
    /** PDF only: an epub reflows, so it has no fixed pages. */
    pageCount: integer('page_count'),
    /** Words a reader reads in it (documents/word-count.ts); null when it couldn't be read. */
    wordCount: integer('word_count'),
    ...rightsColumns(),
    // file: `books/{id}/book.{version}.pdf|epub`.
  },
  (t) => [
    check('document_uploads_license_check', sql`${t.license} IN ('pd', 'cc0')`),
    uniqueIndex('document_uploads_original_url_key').on(t.originalUrl),
  ],
);

export type DocumentUpload = typeof documentUploads.$inferSelect;
export type DocumentFormat = (typeof documentFormat.enumValues)[number];
