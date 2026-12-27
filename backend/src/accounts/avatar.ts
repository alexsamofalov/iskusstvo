import { createHash } from 'node:crypto';
import sharp from 'sharp';

/** At most this big as uploaded; what's stored is far smaller. */
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const SIZE = 512;
const FORMATS = new Set(['jpeg', 'png', 'webp', 'avif', 'heif']);

export class InvalidAvatarError extends Error {}

/**
 * The picture as stored: a 512 px square AVIF, cropped to the centre (faces mostly are), turned
 * upright by its EXIF orientation, with its metadata (GPS included) dropped. The bytes decide
 * the type, never the name or the header the browser sent.
 * @throws InvalidAvatarError for anything that isn't a JPEG, PNG, WebP, AVIF or HEIF picture
 */
export async function processAvatar(
  body: Uint8Array,
): Promise<{ body: Buffer; key: string }> {
  let format: string | undefined;
  try {
    ({ format } = await sharp(body).metadata());
  } catch {
    throw new InvalidAvatarError('That file isn’t a picture we can read');
  }
  if (!format || !FORMATS.has(format))
    throw new InvalidAvatarError('Use a JPEG, PNG, WebP or AVIF picture');
  const out = await sharp(body, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize(SIZE, SIZE, { fit: 'cover', position: 'attention' })
    .avif({ quality: 60 })
    .toBuffer();
  const version = createHash('sha256').update(out).digest('hex').slice(0, 16);
  return { body: out, key: `${version}.avif` };
}

/** Where a user's avatar lives on the public disk. */
export const avatarKey = (userId: string, file: string) =>
  `avatars/${userId}/${file}`;
