import { parseArgs } from 'node:util';
import sharp from 'sharp';
import type { ImageUpload } from '../db/schema.js';
import { InvalidUploadError } from '../images/images.service.js';

export interface UploadCommandDeps {
  uploadFile(
    body: Buffer,
    contentType: string,
  ): Promise<{ image: ImageUpload; queued: boolean }>;
  /** The file's bytes (standard input); empty when nothing was piped in. */
  readInput?: () => Promise<Buffer>;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

export const UPLOAD_USAGE = `Usage: cli images:upload [--name <label>] < painting.jpg

Uploads one image file, read from standard input, and queues its processing
(the same pipeline as a client upload). The type is detected from the bytes.
  --name, -n   label to print with the result (e.g. the file name)
  --help, -h   show this help`;

/** sharp format → MIME type the upload accepts (AVIF is reported as HEIF with AV1). */
export async function detectContentType(
  body: Buffer,
): Promise<string | undefined> {
  try {
    const { format, compression } = await sharp(body).metadata();
    if (format === 'heif')
      return compression === 'av1' ? 'image/avif' : undefined;
    const types: Record<string, string> = {
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      gif: 'image/gif',
      tiff: 'image/tiff',
    };
    return format ? types[format] : undefined;
  } catch {
    return undefined; // not an image sharp can read
  }
}

export async function readStdin(): Promise<Buffer> {
  if (process.stdin.isTTY) return Buffer.alloc(0); // nothing piped in
  return Buffer.concat(await process.stdin.toArray());
}

/**
 * `images:upload` — upload a local file without a browser.
 * @returns process exit code: 0 when queued, 1 if the file was refused, 2 on usage errors
 */
export async function runUploadCommand(
  argv: string[],
  deps: UploadCommandDeps,
): Promise<number> {
  const out = deps.out ?? ((line: string) => console.log(line));
  const err = deps.err ?? ((line: string) => console.error(line));

  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        name: { type: 'string', short: 'n' },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (error) {
    err((error as Error).message);
    err(UPLOAD_USAGE);
    return 2;
  }
  if (parsed.values.help) {
    out(UPLOAD_USAGE);
    return 0;
  }

  const body = await (deps.readInput ?? readStdin)();
  if (body.length === 0) {
    err('No file given: pipe one in, e.g. `cli images:upload < painting.jpg`.');
    return 2;
  }
  const label = parsed.values.name ?? 'stdin';
  const contentType = await detectContentType(body);
  if (!contentType) {
    err(
      `error  ${label}  not a supported image (JPEG, PNG, WebP, AVIF, GIF, TIFF)`,
    );
    return 1;
  }

  try {
    const { image } = await deps.uploadFile(body, contentType);
    out(
      `queued  ${label}  ${image.id}  (${contentType}, ${body.length} bytes)`,
    );
    return 0;
  } catch (error) {
    if (error instanceof InvalidUploadError) {
      err(`error  ${label}  ${error.message}`);
      return 1;
    }
    throw error;
  }
}
