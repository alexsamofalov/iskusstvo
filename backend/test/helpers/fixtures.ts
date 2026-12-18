import sharp from 'sharp';

export interface FixtureOptions {
  width: number;
  height: number;
  format?: 'jpeg' | 'png' | 'webp' | 'tiff' | 'gif';
  /** EXIF orientation 1–8 written into the file. */
  orientation?: number;
  alpha?: boolean;
  colourspace?: 'cmyk' | 'rgb16';
}

/**
 * Generates a test image in memory. Noise is created at 1/8 size and scaled up, which gives a
 * smooth, painting-like texture (pure full-size noise is the slowest possible input for AVIF).
 * No binary fixtures are committed to the repo.
 */
export async function makeImage(opts: FixtureOptions): Promise<Buffer> {
  const channels = opts.alpha ? 4 : 3;
  const texture = await sharp({
    create: {
      width: Math.max(1, Math.ceil(opts.width / 8)),
      height: Math.max(1, Math.ceil(opts.height / 8)),
      channels,
      background: { r: 180, g: 120, b: 60, alpha: opts.alpha ? 0.5 : 1 },
      noise: { type: 'gaussian', mean: 128, sigma: 40 },
    },
  })
    .resize(opts.width, opts.height, { fit: 'fill', kernel: 'cubic' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  let img = sharp(texture.data, { raw: texture.info });
  if (opts.colourspace) img = img.toColourspace(opts.colourspace);
  if (opts.orientation)
    img = img.withMetadata({ orientation: opts.orientation });

  switch (opts.format ?? 'jpeg') {
    case 'png':
      return img.png().toBuffer();
    case 'webp':
      return img.webp().toBuffer();
    case 'tiff':
      return img.tiff().toBuffer();
    case 'gif':
      return img.gif().toBuffer();
    default:
      return img.jpeg({ quality: 90 }).toBuffer();
  }
}
