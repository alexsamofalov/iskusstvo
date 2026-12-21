import type { StorageDisk } from '@nestjs/storage';
import type { ImageUpload } from '../../db/schema/index.js';
import type { ImageModel } from './image.model.js';

/** DB row → GraphQL model. Keys become public URLs; the raw original is never exposed. */
export function toImageModel(
  row: ImageUpload,
  publicDisk: StorageDisk,
): ImageModel {
  const url = (key: string | null) =>
    row.status === 'ready' && key ? publicDisk.url(key) : undefined;
  return {
    id: row.id,
    originalUrl: row.originalUrl,
    dateAdd: row.dateAdd,
    status: row.status,
    error: row.error,
    width: row.width,
    height: row.height,
    ratio: row.ratio,
    dominantColor: row.dominantColor,
    placeholder: row.placeholder,
    license: row.license,
    credit: row.credit,
    sourcePageUrl: row.sourcePageUrl,
    duplicateOfId: row.duplicateOf,
    urls: {
      image: url(row.image),
      social: url(row.imageSocial),
      desktopThumb: url(row.desktopThumb),
      mobileThumb: url(row.mobileThumb),
    },
  };
}

/** Cursor = base64url("<ISO date_add>|<id>"): opaque to clients, exact for the keyset query. */
export function encodeCursor(row: Pick<ImageUpload, 'dateAdd' | 'id'>): string {
  return Buffer.from(`${row.dateAdd.toISOString()}|${row.id}`).toString(
    'base64url',
  );
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** @returns undefined for anything that is not a cursor we issued */
export function decodeCursor(
  cursor: string,
): { dateAdd: Date; id: string } | undefined {
  const [iso, id, ...rest] = Buffer.from(cursor, 'base64url')
    .toString('utf8')
    .split('|');
  const dateAdd = new Date(iso ?? '');
  if (
    rest.length > 0 ||
    !id ||
    !UUID_RE.test(id) ||
    Number.isNaN(dateAdd.getTime())
  )
    return undefined;
  return { dateAdd, id };
}
