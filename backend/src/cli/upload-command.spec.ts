import { Readable } from 'node:stream';
import sharp from 'sharp';
import { makeImage } from '../../test/helpers/fixtures.js';
import { imageRow } from '../../test/helpers/rows.js';
import { InvalidUploadError } from '../images/images.service.js';
import {
  detectContentType,
  readStdin,
  runUploadCommand,
  UPLOAD_USAGE,
} from './upload-command.js';

function setup(input: Buffer = Buffer.alloc(0)) {
  const out: string[] = [];
  const err: string[] = [];
  const row = imageRow({ source: 'upload', originalUrl: null });
  const uploadFile = vi.fn().mockResolvedValue({ image: row, queued: true });
  const deps = {
    uploadFile,
    readInput: async () => input,
    out: (l: string) => out.push(l),
    err: (l: string) => err.push(l),
  };
  return { deps, out, err, uploadFile, row };
}

describe('detectContentType', () => {
  it.each([
    ['jpeg', 'image/jpeg'],
    ['png', 'image/png'],
    ['webp', 'image/webp'],
    ['gif', 'image/gif'],
    ['tiff', 'image/tiff'],
  ] as const)('recognizes %s from its bytes', async (format, type) => {
    const body = await makeImage({ width: 16, height: 16, format });
    await expect(detectContentType(body)).resolves.toBe(type);
  });

  it('recognizes AVIF (sharp reports it as HEIF with AV1)', async () => {
    const body = await sharp({
      create: { width: 16, height: 16, channels: 3, background: '#808080' },
    })
      .avif()
      .toBuffer();
    await expect(detectContentType(body)).resolves.toBe('image/avif');
  });

  it('refuses SVG and non-images', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>',
    );
    await expect(detectContentType(svg)).resolves.toBeUndefined();
    await expect(
      detectContentType(Buffer.from('<html>')),
    ).resolves.toBeUndefined();
  });
});

describe('runUploadCommand', () => {
  it('uploads the piped file with its detected type', async () => {
    const file = await makeImage({ width: 20, height: 10, format: 'png' });
    const { deps, out, uploadFile, row } = setup(file);
    await expect(
      runUploadCommand(['--name', 'bruegel.png'], deps),
    ).resolves.toBe(0);
    expect(uploadFile).toHaveBeenCalledWith(file, 'image/png');
    expect(out[0]).toMatch(
      new RegExp(`^queued\\s+bruegel\\.png\\s+${row.id}\\s+\\(image/png`),
    );
  });

  it('exits 2 when nothing was piped in', async () => {
    const { deps, err, uploadFile } = setup();
    await expect(runUploadCommand([], deps)).resolves.toBe(2);
    expect(err[0]).toMatch(/No file given/);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('exits 1 for a file that is not a supported image', async () => {
    const { deps, err, uploadFile } = setup(Buffer.from('<html>'));
    await expect(runUploadCommand([], deps)).resolves.toBe(1);
    expect(err[0]).toMatch(/error\s+stdin\s+not a supported image/);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('exits 1 when the upload is refused (e.g. too large)', async () => {
    const { deps, err, uploadFile } = setup(
      await makeImage({ width: 8, height: 8 }),
    );
    uploadFile.mockRejectedValue(new InvalidUploadError('Size must be …'));
    await expect(runUploadCommand([], deps)).resolves.toBe(1);
    expect(err[0]).toMatch(/Size must be/);
  });

  it('lets unexpected errors through', async () => {
    const { deps, uploadFile } = setup(
      await makeImage({ width: 8, height: 8 }),
    );
    uploadFile.mockRejectedValue(new Error('S3 down'));
    await expect(runUploadCommand([], deps)).rejects.toThrow('S3 down');
  });

  it('prints help, and usage on unknown options', async () => {
    const help = setup();
    await expect(runUploadCommand(['--help'], help.deps)).resolves.toBe(0);
    expect(help.out).toEqual([UPLOAD_USAGE]);

    const bad = setup();
    await expect(runUploadCommand(['--nope'], bad.deps)).resolves.toBe(2);
    expect(bad.err.at(-1)).toBe(UPLOAD_USAGE);
  });
});

describe('readStdin', () => {
  const real = Object.getOwnPropertyDescriptor(process, 'stdin')!;
  afterEach(() => Object.defineProperty(process, 'stdin', real));

  function fakeStdin(chunks: Buffer[], isTTY: boolean) {
    const stream = Object.assign(Readable.from(chunks), { isTTY });
    Object.defineProperty(process, 'stdin', {
      value: stream,
      configurable: true,
    });
  }

  it('reads everything piped in', async () => {
    fakeStdin([Buffer.from('ab'), Buffer.from('cd')], false);
    await expect(readStdin()).resolves.toEqual(Buffer.from('abcd'));
  });

  it('returns nothing for an interactive terminal (no file piped)', async () => {
    fakeStdin([Buffer.from('typed')], true);
    await expect(readStdin()).resolves.toHaveLength(0);
  });
});
