import { createHash } from 'node:crypto';
import type { DocumentFormat } from '../db/schema/index.js';

export const DOCUMENT_IMPORT_QUEUE = 'document-import';
export const DOCUMENT_IMPORT_JOB = 'import';

/** Outbox topic: "queue the import of this book file", committed together with the row. */
export const DOCUMENT_IMPORT_REQUESTED = 'document.import-requested';

export interface DocumentImportJobData {
  documentId: string;
  /** Set while the job waits for its reserved per-host download slot. */
  hostSlotAt?: number;
}

/** BullMQ deduplication id: one unfinished job per book file. */
export const documentDedupId = (documentId: string) => `document-${documentId}`;

/**
 * Public key, versioned by content: `books/{id}/book.1a2b3c4d.pdf`. Public files are cached
 * `immutable` for a year, so other bytes must get another URL.
 */
export const documentKey = (
  id: string,
  body: Uint8Array,
  format: DocumentFormat,
) =>
  `books/${id}/book.${createHash('sha256').update(body).digest('hex').slice(0, 8)}.${format}`;

export const DOCUMENT_CONTENT_TYPES: Record<DocumentFormat, string> = {
  pdf: 'application/pdf',
  epub: 'application/epub+zip',
};
