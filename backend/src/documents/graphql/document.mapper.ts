import type { StorageDisk } from '@nestjs/storage';
import type { DocumentUpload } from '../../db/schema/index.js';
import type { DocumentModel } from './document.model.js';

/** DB row → GraphQL model; the S3 key becomes the public URL once the file is ready. */
export function toDocumentModel(
  row: DocumentUpload,
  publicDisk: StorageDisk,
): DocumentModel {
  return {
    id: row.id,
    originalUrl: row.originalUrl,
    dateAdd: row.dateAdd,
    status: row.status,
    error: row.error,
    url: row.status === 'ready' && row.file ? publicDisk.url(row.file) : null,
    format: row.format,
    pageCount: row.pageCount,
    sizeBytes: row.sizeBytes,
    license: row.license,
    credit: row.credit,
    sourcePageUrl: row.sourcePageUrl,
  };
}
