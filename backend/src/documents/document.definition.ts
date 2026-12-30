import { syncReadingMinutes } from './reading-time.js';
import { documentUploads, type DocumentUpload } from '../db/schema/index.js';
import {
  createMediaImport,
  type MediaImportDefinition,
} from '../uploads/media-import.js';
import type { MediaRule } from '../uploads/safe-download.js';
import { probeDocument, type DocumentInfo } from './document-probe.js';
import {
  DOCUMENT_CONTENT_TYPES,
  DOCUMENT_IMPORT_QUEUE,
  DOCUMENT_IMPORT_REQUESTED,
  documentDedupId,
  documentKey,
} from './document.constants.js';

/**
 * pdf and epub under the names servers use for them. octet-stream and zip too: plenty of file
 * hosts send those, and the bytes are checked anyway (probeDocument).
 */
export const DOCUMENT_MEDIA: MediaRule = {
  accept: 'application/pdf, application/epub+zip, */*;q=0.1',
  allows: (type) =>
    [
      'application/pdf',
      'application/x-pdf',
      'application/epub+zip',
      'application/zip',
      'application/octet-stream',
    ].includes(type),
  noun: 'Book file',
  description: 'a pdf or epub file',
};

/** What makes book files a kind of import: format detection and the page count. */
export const DOCUMENT_DEFINITION: MediaImportDefinition<DocumentInfo> = {
  name: 'Document',
  table: documentUploads,
  queue: DOCUMENT_IMPORT_QUEUE,
  topic: DOCUMENT_IMPORT_REQUESTED,
  idKey: 'documentId',
  dedupId: documentDedupId,
  media: DOCUMENT_MEDIA,
  rights: true,
  settings: {
    maxBytes: 'DOCUMENT_IMPORT_MAX_BYTES',
    timeoutMs: 'DOCUMENT_IMPORT_TIMEOUT_MS',
    attempts: 'DOCUMENT_IMPORT_ATTEMPTS',
    backoffMs: 'DOCUMENT_IMPORT_BACKOFF_MS',
    concurrency: 'DOCUMENT_WORKER_CONCURRENCY',
  },
  probe: probeDocument,
  key: (id, body, info) => documentKey(id, body, info.format),
  contentType: (info) => DOCUMENT_CONTENT_TYPES[info.format],
  // The books of this file get its reading time (`cli books:reading-time` redoes it).
  afterReady: async (db, id) => {
    await syncReadingMinutes(db, { documentId: id });
  },
  describe: (info) =>
    info.pageCount === null
      ? info.format
      : `${info.format}, ${info.pageCount} pages`,
};

/** The book file import: the shared pipeline for DOCUMENT_DEFINITION. */
export const documentImport = createMediaImport<DocumentInfo, DocumentUpload>(
  DOCUMENT_DEFINITION,
);

/** The entry point for importing book files (API, CLI). Inject it with @Inject(DocumentService). */
export const DocumentService = documentImport.Service;
export type DocumentService = InstanceType<typeof DocumentService>;
