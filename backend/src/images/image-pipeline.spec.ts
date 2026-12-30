import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { makeImage } from '../../test/helpers/fixtures.js';
import {
  thumbHashToApproximateAspectRatio,
  thumbHashToAverageRGBA,
} from 'thumbhash';
import {
  configureSharp,
  extensionForFormat,
  fitOriginal,
  InvalidImageError,
  processImage,
  VARIANTS,
  type EncodedImage,
} from './image-pipeline.js';

async function inspect(img: EncodedImage) {
  return sharp(img.body).metadata();
}

describe('processImage', () => {
  it('creates AVIF variants and a 1200×630 social JPEG from a large landscape', async () => {
    const result = await processImage(
      await makeImage({ width: 3200, height: 2000 }),
    );

    expect(result).toMatchObject({
      width: 3200,
      height: 2000,
      ratio: 1.6,
      sourceFormat: 'jpeg',
    });

    for (const variant of [
      result.image,
      result.desktopThumb,
      result.mobileThumb,
    ]) {
      expect(variant.contentType).toBe('image/avif');
      expect((await inspect(variant)).format).toBe('heif'); // AVIF is HEIF-based
    }
    expect(result.image).toMatchObject({ width: 2560, height: 1600 });
    expect(result.desktopThumb).toMatchObject({ width: 2000, height: 1250 });
    expect(result.mobileThumb).toMatchObject({ width: 480, height: 300 });

    expect(result.social).toMatchObject({
      contentType: 'image/jpeg',
      width: 1200,
      height: 630,
    });
    const social = await inspect(result.social);
    expect(social.format).toBe('jpeg');
    expect(social.isProgressive).toBe(true);
  });

  it('limits a tall portrait by height (fit inside 2560×2560)', async () => {
    const result = await processImage(
      await makeImage({ width: 1500, height: 3000 }),
    );
    expect(result.ratio).toBe(0.5);
    expect(result.image).toMatchObject({ width: 1280, height: 2560 });
    expect(result.desktopThumb).toMatchObject({ width: 1280, height: 2560 });
    expect(result.social).toMatchObject({ width: 1200, height: 630 });
  });

  it('handles a square image', async () => {
    const result = await processImage(
      await makeImage({ width: 1000, height: 1000 }),
    );
    expect(result.ratio).toBe(1);
    expect(result.image).toMatchObject({ width: 1000, height: 1000 });
    expect(result.mobileThumb).toMatchObject({ width: 480, height: 480 });
  });

  it('never upscales small images', async () => {
    const result = await processImage(
      await makeImage({ width: 300, height: 200 }),
    );
    expect(result.image).toMatchObject({ width: 300, height: 200 });
    expect(result.desktopThumb).toMatchObject({ width: 300, height: 200 });
    expect(result.mobileThumb).toMatchObject({ width: 300, height: 200 });
    // The social card is a fixed canvas: the small painting is letterboxed, not stretched.
    expect(result.social).toMatchObject({ width: 1200, height: 630 });
  });

  it('applies EXIF orientation before computing size and ratio', async () => {
    // Stored as 1200×800 with orientation 6 (rotate 90°) → displayed as 800×1200.
    const result = await processImage(
      await makeImage({ width: 1200, height: 800, orientation: 6 }),
    );
    expect(result).toMatchObject({ width: 800, height: 1200 });
    expect(result.ratio).toBeCloseTo(2 / 3, 10);
    expect(result.desktopThumb).toMatchObject({ width: 800, height: 1200 });
    expect((await inspect(result.image)).orientation).toBeUndefined();
  });

  it('flattens transparency for the JPEG but keeps alpha in AVIF', async () => {
    const result = await processImage(
      await makeImage({ width: 900, height: 600, format: 'png', alpha: true }),
    );
    expect(result.sourceFormat).toBe('png');
    expect((await inspect(result.social)).hasAlpha).toBe(false);
    expect((await inspect(result.image)).hasAlpha).toBe(true);
  });

  it.each([
    ['CMYK JPEG', { colourspace: 'cmyk' as const }],
    ['16-bit PNG', { colourspace: 'rgb16' as const, format: 'png' as const }],
  ])('converts %s to 8-bit sRGB', async (_name, opts) => {
    const result = await processImage(
      await makeImage({ width: 640, height: 480, ...opts }),
    );
    for (const variant of [result.image, result.social]) {
      const meta = await inspect(variant);
      expect(meta.space).toBe('srgb');
      expect(meta.depth).toBe('uchar');
    }
  });

  it.each(['webp', 'tiff', 'gif'] as const)(
    'accepts %s sources',
    async (format) => {
      const result = await processImage(
        await makeImage({ width: 400, height: 300, format }),
      );
      expect(result.sourceFormat).toBe(format);
      expect(result.image.contentType).toBe('image/avif');
    },
  );

  it('strips EXIF/ICC metadata from outputs', async () => {
    const input = await sharp({
      create: { width: 500, height: 400, channels: 3, background: '#884422' },
    })
      .withMetadata({ exif: { IFD0: { Copyright: 'secret-camera-owner' } } })
      .jpeg()
      .toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();

    const result = await processImage(input);
    for (const variant of [
      result.image,
      result.desktopThumb,
      result.mobileThumb,
      result.social,
    ]) {
      const meta = await inspect(variant);
      expect(meta.exif).toBeUndefined();
    }
  });

  it('letterboxes the social image with the dominant color of the painting', async () => {
    const red = await sharp({
      create: {
        width: 600,
        height: 600,
        channels: 3,
        background: { r: 200, g: 20, b: 20 },
      },
    })
      .jpeg()
      .toBuffer();
    const result = await processImage(red);
    // Top-left pixel is in the side padding of a square image on a 1200×630 canvas.
    const { data } = await sharp(result.social.body)
      .extract({ left: 0, top: 0, width: 1, height: 1 })
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(data[0]).toBeGreaterThan(150);
    expect(data[1]).toBeLessThan(80);
    expect(data[2]).toBeLessThan(80);
  });

  it('rejects bytes that are not an image', async () => {
    await expect(
      processImage(Buffer.from('definitely not an image')),
    ).rejects.toBeInstanceOf(InvalidImageError);
  });

  it('rejects a truncated image', async () => {
    const jpeg = await makeImage({ width: 800, height: 600 });
    await expect(
      processImage(jpeg.subarray(0, jpeg.length / 3)),
    ).rejects.toThrow();
  });

  it('returns the dominant color and a ThumbHash placeholder', async () => {
    const red = await sharp({
      create: { width: 900, height: 600, channels: 3, background: '#c81e1e' },
    })
      .png()
      .toBuffer();
    const result = await processImage(red);

    expect(result.dominantColor).toMatch(/^#[0-9a-f]{6}$/);
    // stats().dominant buckets colors, so allow a small tolerance per channel.
    const [r, g, b] = [1, 3, 5].map((i) =>
      parseInt(result.dominantColor.slice(i, i + 2), 16),
    );
    expect(r).toBeGreaterThan(180);
    expect(g).toBeLessThan(60);
    expect(b).toBeLessThan(60);

    const hash = Buffer.from(result.placeholder, 'base64');
    expect(hash.length).toBeLessThanOrEqual(30);
    expect(thumbHashToApproximateAspectRatio(hash)).toBeCloseTo(1.5, 0);
    expect(thumbHashToAverageRGBA(hash).r).toBeGreaterThan(0.6);
  });

  it('encodes a portrait placeholder with the oriented aspect ratio', async () => {
    const result = await processImage(
      await makeImage({ width: 1200, height: 800, orientation: 6 }),
    );
    const hash = Buffer.from(result.placeholder, 'base64');
    expect(thumbHashToApproximateAspectRatio(hash)).toBeLessThan(1);
  });

  it('rejects SVG', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
    );
    await expect(processImage(svg)).rejects.toThrow(/SVG/);
  });

  it('exposes the variant specs used by the pipeline', () => {
    expect(VARIANTS.social).toMatchObject({ width: 1200, height: 630 });
  });
});

describe('configureSharp', () => {
  afterEach(() => configureSharp());

  it('disables the libvips cache and sets the thread count', () => {
    configureSharp(2);
    expect(sharp.concurrency()).toBe(2);
    expect(sharp.cache().files.max).toBe(0);
  });
});

describe('extensionForFormat', () => {
  it.each([
    ['jpeg', 'jpg'],
    ['tiff', 'tif'],
    ['heif', 'heic'],
    ['png', 'png'],
    ['webp', 'webp'],
  ])('%s → %s', (format, ext) => {
    expect(extensionForFormat(format)).toBe(ext);
  });
});

/** Random pixels compress badly: a PNG of them is big. */
async function noise(width: number, height: number): Promise<Buffer> {
  const data = randomBytes(width * height * 3);
  return sharp(data, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

describe('fitOriginal', () => {
  it('leaves an original within the limit alone', async () => {
    const small = await makeImage({ width: 200, height: 100 });
    await expect(fitOriginal(small, small.length)).resolves.toBeUndefined();
  });

  it('re-encodes a bigger original as a JPEG within the limit, at full size when it can', async () => {
    const big = await noise(400, 300);
    const limit = Math.floor(big.length * 0.8);
    const fitted = await fitOriginal(big, limit);
    expect(fitted!.body.length).toBeLessThanOrEqual(limit);
    expect(fitted).toMatchObject({
      contentType: 'image/jpeg',
      width: 400,
      height: 300,
    });
    expect((await sharp(fitted!.body).metadata()).format).toBe('jpeg');
  });

  it('scales the image down when quality alone is not enough', async () => {
    const big = await noise(800, 400);
    const fitted = await fitOriginal(big, 64 * 1024);
    expect(fitted!.body.length).toBeLessThanOrEqual(64 * 1024);
    expect(fitted!.width).toBeLessThan(800);
    expect(fitted!.width / fitted!.height).toBeCloseTo(2, 1);
  });

  it('applies the EXIF orientation', async () => {
    const big = await sharp(await noise(300, 100))
      .withMetadata({ orientation: 6 })
      .png()
      .toBuffer();
    const fitted = await fitOriginal(big, big.length - 1);
    expect(fitted).toMatchObject({ width: 100, height: 300 });
  });
});
