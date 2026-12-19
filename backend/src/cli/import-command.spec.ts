import { imageRow } from '../../test/helpers/rows.js';
import { InvalidSourceUrlError } from '../uploads/url-normalize.js';
import {
  AUDIO_USAGE,
  parseUrlList,
  runImportCommand,
  USAGE,
  type EnqueueOutcome,
} from './import-command.js';

function setup(files: Record<string, string> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const enqueueImport = vi.fn(async (url: string): Promise<EnqueueOutcome> => {
    if (url.includes('bad'))
      throw new InvalidSourceUrlError('Only http and https URLs are allowed');
    if (url.includes('known')) {
      return {
        item: imageRow({ originalUrl: url, status: 'ready' }),
        created: false,
        queued: false,
      };
    }
    if (url.includes('retry')) {
      return {
        item: imageRow({ originalUrl: url }),
        created: false,
        queued: true,
      };
    }
    return {
      item: imageRow({ originalUrl: url }),
      created: true,
      queued: true,
    };
  });
  const deps = {
    enqueueImport,
    out: (line: string) => out.push(line),
    err: (line: string) => err.push(line),
    readFile: async (path: string) => {
      if (!(path in files)) throw new Error('ENOENT: no such file');
      return files[path];
    },
  };
  return { deps, out, err, enqueueImport };
}

describe('parseUrlList', () => {
  it('trims lines and skips blanks and comments', () => {
    expect(
      parseUrlList(
        '# paintings\nhttps://a.test/1.jpg\r\n\n  https://a.test/2.jpg  \n # x\n',
      ),
    ).toEqual(['https://a.test/1.jpg', 'https://a.test/2.jpg']);
  });
});

describe('runImportCommand', () => {
  it('queues positional URLs and prints a summary', async () => {
    const { deps, out, enqueueImport } = setup();
    const code = await runImportCommand(
      ['https://a.test/1.jpg', 'https://a.test/2.jpg'],
      deps,
    );
    expect(code).toBe(0);
    expect(enqueueImport).toHaveBeenCalledTimes(2);
    expect(enqueueImport).toHaveBeenCalledWith('https://a.test/1.jpg', {
      retryFailed: false,
    });
    expect(out.filter((l) => l.startsWith('queued'))).toHaveLength(2);
    expect(out.at(-1)).toContain(
      '2 queued, 0 requeued, 0 already known, 0 failed',
    );
  });

  it('reads URLs from --file in addition to positionals', async () => {
    const { deps, enqueueImport } = setup({
      'urls.txt': 'https://a.test/f1.jpg\n# c\nhttps://a.test/f2.jpg',
    });
    const code = await runImportCommand(
      ['--file', 'urls.txt', 'https://a.test/p.jpg'],
      deps,
    );
    expect(code).toBe(0);
    expect(enqueueImport.mock.calls.map((c) => c[0])).toEqual([
      'https://a.test/p.jpg',
      'https://a.test/f1.jpg',
      'https://a.test/f2.jpg',
    ]);
  });

  it('passes --retry-failed through and reports requeued/known URLs', async () => {
    const { deps, out, enqueueImport } = setup();
    await runImportCommand(
      [
        '--retry-failed',
        'https://a.test/retry.jpg',
        'https://a.test/known.jpg',
      ],
      deps,
    );
    expect(enqueueImport).toHaveBeenCalledWith('https://a.test/retry.jpg', {
      retryFailed: true,
    });
    expect(out.some((l) => l.startsWith('requeued'))).toBe(true);
    expect(out.some((l) => l.startsWith('exists (ready)'))).toBe(true);
    expect(out.at(-1)).toContain(
      '0 queued, 1 requeued, 1 already known, 0 failed',
    );
  });

  it('continues after a bad URL and exits with 1', async () => {
    const { deps, err, out, enqueueImport } = setup();
    const code = await runImportCommand(
      ['ftp://bad', 'https://a.test/ok.jpg'],
      deps,
    );
    expect(code).toBe(1);
    expect(enqueueImport).toHaveBeenCalledTimes(2);
    expect(err[0]).toMatch(/error\s+ftp:\/\/bad\s+Only http and https/);
    expect(out.at(-1)).toContain(
      '1 queued, 0 requeued, 0 already known, 1 failed',
    );
  });

  it('exits with 2 when no URLs are given', async () => {
    const { deps, err } = setup();
    expect(await runImportCommand([], deps)).toBe(2);
    expect(err).toContain('No URLs given.');
  });

  it('exits with 2 when the file cannot be read', async () => {
    const { deps, err } = setup();
    expect(await runImportCommand(['-f', 'missing.txt'], deps)).toBe(2);
    expect(err[0]).toMatch(/Cannot read missing.txt/);
  });

  it('exits with 2 on unknown options', async () => {
    const { deps, err } = setup();
    expect(await runImportCommand(['--nope'], deps)).toBe(2);
    expect(err).toContain(USAGE);
  });

  it('prints usage with --help', async () => {
    const { deps, out, enqueueImport } = setup();
    expect(await runImportCommand(['-h'], deps)).toBe(0);
    expect(out).toEqual([USAGE]);
    expect(enqueueImport).not.toHaveBeenCalled();
  });

  it('prints the help it is given (audio:import)', async () => {
    const { deps, out } = setup();
    expect(
      await runImportCommand(['--help'], { ...deps, usage: AUDIO_USAGE }),
    ).toBe(0);
    expect(out).toEqual([AUDIO_USAGE]);
    expect(AUDIO_USAGE).toMatch(/cli audio:import .*\n\nQueues mp3 files/);
  });

  it('defaults to console output and real file reading', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const code = await runImportCommand(
      ['-f', '/definitely/missing/file.txt'],
      {
        enqueueImport: vi.fn(),
      },
    );
    expect(code).toBe(2);
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/Cannot read/));
    await runImportCommand(['--help'], { enqueueImport: vi.fn() });
    expect(log).toHaveBeenCalledWith(USAGE);
    vi.restoreAllMocks();
  });
});
