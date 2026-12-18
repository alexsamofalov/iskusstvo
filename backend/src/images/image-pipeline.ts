import sharp, { type Metadata, type Sharp, type SharpOptions } from 'sharp';
import { rgbaToThumbHash } from 'thumbhash';

/** Output specs. Paintings have fine texture, so quality is higher than typical photo defaults. */
export const VARIANTS = {
  image: { maxSize: 2560, quality: 62 },
  desktopThumb: { width: 800, quality: 55 },
  mobileThumb: { width: 480, quality: 55 },
  social: { width: 1200, height: 630, quality: 82 },
} as const;

const AVIF_EFFORT = 4; // 0 (fast) … 9 (smallest); 4 is libvips' default trade-off

export interface EncodedImage {
  body: Buffer;
  contentType: 'image/avif' | 'image/jpeg';
  width: number;
  height: number;
}

export interface ProcessedImage {
  /** Source dimensions after applying EXIF orientation. */
  width: number;
  height: number;
  ratio: number;
  /** Detected source format, e.g. "jpeg", "png". */
  sourceFormat: string;
  /** Dominant color as #rrggbb: a placeholder background before the image loads. */
  dominantColor: string;
  /** ThumbHash (base64, ~25 bytes): a blurred preview the browser can paint instantly. */
  placeholder: string;
  image: EncodedImage;
  desktopThumb: EncodedImage;
  mobileThumb: EncodedImage;
  social: EncodedImage;
}

export class InvalidImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidImageError';
  }
}

const SOURCE_OPTIONS: SharpOptions = {
  failOn: 'error',
  // Decode top to bottom in one pass: less memory, and we only read the source once.
  sequentialRead: true,
  // ~16k × 16k; protects the worker from decompression bombs.
  limitInputPixels: 268_402_689,
};

/** File extension for the stored original, from the detected format. */
export function extensionForFormat(format: string): string {
  const map: Record<string, string> = {
    jpeg: 'jpg',
    tiff: 'tif',
    heif: 'heic',
    svg: 'svg',
  };
  return map[format] ?? format;
}

/** Max side of the ThumbHash input (the algorithm's limit is 100). */
const PLACEHOLDER_SIZE = 100;

/**
 * Tunes libvips for a worker that runs one-shot jobs: the operation cache only helps when
 * the same input is processed repeatedly, so it just holds memory here.
 * `threads` caps libvips threads per image (0 = one per CPU core).
 */
export function configureSharp(threads = 0): void {
  sharp.cache(false);
  sharp.concurrency(threads);
}

/**
 * Turns an original image into the web derivatives:
 *  - image:        AVIF, fits inside 2560×2560, never upscaled
 *  - desktopThumb: AVIF, 800px wide
 *  - mobileThumb:  AVIF, 480px wide
 *  - social:       JPEG 1200×630 (Open Graph / X card), whole painting letterboxed on its dominant color
 * All outputs: EXIF orientation applied, converted to sRGB, metadata stripped.
 *
 * The source is decoded once, into an oriented sRGB intermediate no larger than the
 * biggest output. Every variant is then derived from that (already small) raw buffer
 * in parallel, instead of decoding a possibly 50 MB original once per variant.
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  const meta = await readMetadata(input);
  const { width, height } = meta.autoOrient;

  const { data, info } = await sharp(input, SOURCE_OPTIONS)
    .autoOrient()
    .toColourspace('srgb')
    .resize({
      width: VARIANTS.image.maxSize,
      height: VARIANTS.image.maxSize,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const raw = {
    width: info.width,
    height: info.height,
    channels: info.channels,
  };
  const from = (): Sharp => sharp(data, { raw });

  const thumb = await from()
    .resize(PLACEHOLDER_SIZE, PLACEHOLDER_SIZE, { fit: 'inside' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { dominant } = await sharp(thumb.data, { raw: thumb.info }).stats();
  const background = { r: dominant.r, g: dominant.g, b: dominant.b, alpha: 1 };
  const placeholder = Buffer.from(
    rgbaToThumbHash(thumb.info.width, thumb.info.height, thumb.data),
  ).toString('base64');

  const [image, desktopThumb, mobileThumb, social] = await Promise.all([
    encode(
      from().avif({ quality: VARIANTS.image.quality, effort: AVIF_EFFORT }),
      'image/avif',
    ),
    encode(
      from()
        .resize({
          width: VARIANTS.desktopThumb.width,
          withoutEnlargement: true,
        })
        .avif({ quality: VARIANTS.desktopThumb.quality, effort: AVIF_EFFORT }),
      'image/avif',
    ),
    encode(
      from()
        .resize({ width: VARIANTS.mobileThumb.width, withoutEnlargement: true })
        .avif({ quality: VARIANTS.mobileThumb.quality, effort: AVIF_EFFORT }),
      'image/avif',
    ),
    encode(
      from()
        .flatten({ background })
        .resize(VARIANTS.social.width, VARIANTS.social.height, {
          fit: 'contain',
          background,
        })
        .jpeg({
          quality: VARIANTS.social.quality,
          mozjpeg: true,
          progressive: true,
        }),
      'image/jpeg',
    ),
  ]);

  return {
    width,
    height,
    ratio: width / height,
    sourceFormat: meta.format,
    dominantColor: toHex(dominant),
    placeholder,
    image,
    desktopThumb,
    mobileThumb,
    social,
  };
}

function toHex({ r, g, b }: { r: number; g: number; b: number }): string {
  return (
    '#' +
    [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')
  );
}

async function readMetadata(input: Buffer) {
  let meta: Metadata;
  try {
    meta = await sharp(input, SOURCE_OPTIONS).metadata();
  } catch (error) {
    throw new InvalidImageError(
      `Unreadable image: ${(error as Error).message}`,
    );
  }
  if (!meta.format || !meta.width || !meta.height) {
    throw new InvalidImageError('Unreadable image: unknown format or size');
  }
  if (meta.format === 'svg')
    throw new InvalidImageError('Vector (SVG) images are not supported');
  return {
    ...meta,
    format: meta.format,
    width: meta.width,
    height: meta.height,
  };
}

async function encode(
  pipeline: Sharp,
  contentType: EncodedImage['contentType'],
): Promise<EncodedImage> {
  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
  return { body: data, contentType, width: info.width, height: info.height };
}
