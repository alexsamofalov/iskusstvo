import { BLOCKED_PAUSE_MS } from './firewall.js';
import { createHash } from 'node:crypto';
import dns from 'node:dns';
import {
  sendImage,
  startTestServer,
  type TestServer,
} from '../../test/helpers/http-server.js';
import {
  BlockedAddressError,
  createGuardedLookup,
  DownloadError,
  IMAGE_MEDIA,
  parseRetryAfter,
  safeDownload,
  type DownloadOptions,
} from './safe-download.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);

const options = (
  overrides: Partial<DownloadOptions> = {},
): DownloadOptions => ({
  maxBytes: 1024 * 1024,
  timeoutMs: 2000,
  maxRedirects: 3,
  userAgent: 'test-agent/1.0',
  allowPrivateHosts: true,
  ...overrides,
});

describe('safeDownload', () => {
  let server: TestServer;

  beforeEach(async () => {
    server = await startTestServer();
  });

  afterEach(async () => {
    await server.close();
  });

  it('downloads an image and reports its content type', async () => {
    server.routes.set('/a.jpg', sendImage(JPEG, 'image/JPEG; charset=binary'));
    const result = await safeDownload(`${server.url}/a.jpg`, options());
    expect(result.body.equals(JPEG)).toBe(true);
    expect(result.contentType).toBe('image/jpeg');
    expect(result.finalUrl).toBe(`${server.url}/a.jpg`);
    expect(result.sha256).toBe(createHash('sha256').update(JPEG).digest('hex'));
  });

  it('takes other media types when told to, with its Accept header', async () => {
    const audio = {
      accept: 'audio/mpeg',
      allows: (type: string) => type === 'audio/mpeg',
      noun: 'Audio',
      description: 'an mp3 file',
    };
    let accept: string | undefined;
    server.routes.set('/a.mp3', (req, res) => {
      accept = req.headers.accept;
      sendImage(JPEG, 'audio/mpeg')(req, res);
    });
    const result = await safeDownload(
      `${server.url}/a.mp3`,
      options({ media: audio }),
    );
    expect(result.contentType).toBe('audio/mpeg');
    expect(accept).toBe('audio/mpeg');

    server.routes.set('/a.jpg', sendImage(JPEG, 'image/jpeg'));
    await expect(
      safeDownload(`${server.url}/a.jpg`, options({ media: audio })),
    ).rejects.toMatchObject({
      retryable: false,
      message: expect.stringMatching(/Not an mp3 file/),
    });
    await expect(
      safeDownload(
        `${server.url}/a.mp3`,
        options({ media: audio, maxBytes: 4 }),
      ),
    ).rejects.toMatchObject({
      message: expect.stringMatching(/^Audio is larger/),
    });
    expect(IMAGE_MEDIA.allows('image/svg+xml')).toBe(false);
  });

  it('passes the Retry-After of a 429/503 on to the caller', async () => {
    server.routes.set('/busy', (_req, res) =>
      res.writeHead(503, { 'retry-after': '7' }).end(),
    );
    await expect(
      safeDownload(`${server.url}/busy`, options()),
    ).rejects.toMatchObject({
      retryable: true,
      retryAfterMs: 7000,
    });
  });

  it('takes a firewall 403 as a block to wait out, and a plain 403 as final', async () => {
    server.routes.set('/blocked', (_req, res) =>
      res.writeHead(403, { server: 'cloudflare' }).end(),
    );
    server.routes.set('/forbidden', (_req, res) => res.writeHead(403).end());
    await expect(
      safeDownload(`${server.url}/blocked`, options()),
    ).rejects.toMatchObject({
      retryable: true,
      retryAfterMs: BLOCKED_PAUSE_MS,
      status: 403,
    });
    await expect(
      safeDownload(`${server.url}/forbidden`, options()),
    ).rejects.toMatchObject({ retryable: false, status: 403 });
  });

  it('ignores Retry-After on permanent errors', async () => {
    server.routes.set('/gone', (_req, res) =>
      res.writeHead(404, { 'retry-after': '7' }).end(),
    );
    await expect(
      safeDownload(`${server.url}/gone`, options()),
    ).rejects.toMatchObject({
      retryable: false,
      retryAfterMs: undefined,
    });
  });

  it('sends our User-Agent and an image Accept header', async () => {
    let headers: Record<string, unknown> = {};
    server.routes.set('/a.jpg', (req, res) => {
      headers = req.headers;
      sendImage(JPEG)(req, res);
    });
    await safeDownload(`${server.url}/a.jpg`, options());
    expect(headers['user-agent']).toBe('test-agent/1.0');
    expect(headers.accept).toBe('image/*');
  });

  it('follows redirects (relative and absolute) up to the limit', async () => {
    server.routes.set('/r1', (_req, res) =>
      res.writeHead(301, { location: '/r2' }).end(),
    );
    server.routes.set('/r2', (_req, res) =>
      res.writeHead(302, { location: `${server.url}/r3` }).end(),
    );
    server.routes.set('/r3', (_req, res) =>
      res.writeHead(307, { location: '/final.png' }).end(),
    );
    server.routes.set('/final.png', sendImage(JPEG, 'image/png'));

    const result = await safeDownload(
      `${server.url}/r1`,
      options({ maxRedirects: 3 }),
    );
    expect(result.finalUrl).toBe(`${server.url}/final.png`);
    expect(server.requests).toEqual(['/r1', '/r2', '/r3', '/final.png']);
  });

  it('fails permanently on too many redirects', async () => {
    server.routes.set('/loop', (_req, res) =>
      res.writeHead(302, { location: '/loop' }).end(),
    );
    const error = await safeDownload(
      `${server.url}/loop`,
      options({ maxRedirects: 2 }),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DownloadError);
    expect(error).toMatchObject({
      retryable: false,
      message: expect.stringMatching(/redirects/),
    });
    expect(server.requests).toHaveLength(3);
  });

  it('fails on a redirect without Location', async () => {
    server.routes.set('/bad', (_req, res) => res.writeHead(302).end());
    await expect(
      safeDownload(`${server.url}/bad`, options()),
    ).rejects.toMatchObject({
      retryable: false,
      message: expect.stringMatching(/Location/),
    });
  });

  it('refuses redirects to non-http protocols', async () => {
    server.routes.set('/r', (_req, res) =>
      res.writeHead(302, { location: 'file:///etc/passwd' }).end(),
    );
    await expect(
      safeDownload(`${server.url}/r`, options()),
    ).rejects.toMatchObject({
      retryable: false,
      message: expect.stringMatching(/protocol/),
    });
  });

  it.each([
    [404, false],
    [403, false],
    [410, false],
    [429, true],
    [500, true],
    [503, true],
  ])('HTTP %i → retryable=%s', async (status, retryable) => {
    server.routes.set('/x', (_req, res) => res.writeHead(status).end('nope'));
    await expect(
      safeDownload(`${server.url}/x`, options()),
    ).rejects.toMatchObject({
      retryable,
      message: `Source responded with HTTP ${status}`,
    });
  });

  it.each([
    ['text/html', 'text/html'],
    ['application/octet-stream', 'application/octet-stream'],
    ['SVG', 'image/svg+xml'],
  ])('rejects non-raster content (%s)', async (_name, type) => {
    server.routes.set('/x', sendImage(JPEG, type));
    await expect(
      safeDownload(`${server.url}/x`, options()),
    ).rejects.toMatchObject({
      retryable: false,
      message: expect.stringMatching(/Not a raster image/),
    });
  });

  it('rejects a missing content type', async () => {
    server.routes.set('/x', (_req, res) => {
      res.removeHeader('content-type');
      res.end(JPEG);
    });
    await expect(safeDownload(`${server.url}/x`, options())).rejects.toThrow(
      /content-type: none/,
    );
  });

  it('rejects early when Content-Length exceeds the limit', async () => {
    server.routes.set('/big', sendImage(Buffer.alloc(2000)));
    await expect(
      safeDownload(`${server.url}/big`, options({ maxBytes: 1000 })),
    ).rejects.toMatchObject({
      retryable: false,
      message: expect.stringMatching(/larger than/),
    });
  });

  it('aborts mid-stream when a body without Content-Length grows too large', async () => {
    server.routes.set('/stream', (_req, res) => {
      res.writeHead(200, { 'content-type': 'image/jpeg' }); // chunked, no length
      const chunk = Buffer.alloc(512);
      for (let i = 0; i < 10; i++) res.write(chunk);
      res.end();
    });
    await expect(
      safeDownload(`${server.url}/stream`, options({ maxBytes: 2000 })),
    ).rejects.toMatchObject({
      retryable: false,
      message: expect.stringMatching(/larger than/),
    });
  });

  it('accepts a chunked body under the limit', async () => {
    server.routes.set('/stream', (_req, res) => {
      res.writeHead(200, { 'content-type': 'image/webp' });
      res.write(JPEG.subarray(0, 4));
      res.end(JPEG.subarray(4));
    });
    const result = await safeDownload(`${server.url}/stream`, options());
    expect(result.body.equals(JPEG)).toBe(true);
  });

  it('times out when the server never answers (retryable)', async () => {
    server.routes.set('/slow', () => {
      /* never respond */
    });
    await expect(
      safeDownload(`${server.url}/slow`, options({ timeoutMs: 200 })),
    ).rejects.toMatchObject({ retryable: true, message: 'Download timed out' });
  });

  it('times out when the body stalls (retryable)', async () => {
    server.routes.set('/stall', (_req, res) => {
      res.writeHead(200, {
        'content-type': 'image/jpeg',
        'content-length': 100,
      });
      res.write(Buffer.alloc(10)); // then nothing
    });
    await expect(
      safeDownload(`${server.url}/stall`, options({ timeoutMs: 300 })),
    ).rejects.toMatchObject({
      retryable: true,
      message: expect.stringMatching(/timed out|closed/),
    });
  });

  it('treats a dropped connection as retryable', async () => {
    server.routes.set('/drop', (req) => req.socket.destroy());
    await expect(
      safeDownload(`${server.url}/drop`, options()),
    ).rejects.toMatchObject({
      retryable: true,
      message: expect.stringMatching(/Download failed/),
    });
  });

  it('treats a connection closed mid-body as retryable', async () => {
    server.routes.set('/cut', (_req, res) => {
      res.writeHead(200, {
        'content-type': 'image/jpeg',
        'content-length': 1000,
      });
      res.write(Buffer.alloc(10), () => res.socket?.destroy());
    });
    await expect(
      safeDownload(`${server.url}/cut`, options()),
    ).rejects.toMatchObject({
      retryable: true,
    });
  });

  describe('SSRF protection (allowPrivateHosts: false)', () => {
    it.each([
      ['loopback literal', (s: TestServer) => `${s.url}/a.jpg`],
      [
        'hostname resolving to loopback',
        (s: TestServer) => `${s.url.replace('127.0.0.1', 'localhost')}/a.jpg`,
      ],
      ['IPv6 loopback literal', () => 'http://[::1]:9/a.jpg'],
      [
        'cloud metadata address',
        () => 'http://169.254.169.254/latest/meta-data/',
      ],
      ['private network', () => 'http://10.0.0.1/a.jpg'],
    ])('blocks %s before sending a request', async (_name, makeUrl) => {
      server.routes.set('/a.jpg', sendImage(JPEG));
      const error = await safeDownload(
        makeUrl(server),
        options({ allowPrivateHosts: false }),
      ).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BlockedAddressError);
      expect(error).toMatchObject({ retryable: false });
      expect(server.requests).toHaveLength(0);
    });
  });
});

describe('createGuardedLookup', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function fakeDns(addresses: { address: string; family: number }[] | Error) {
    vi.spyOn(dns, 'lookup').mockImplementation(((
      _host: string,
      _opts: unknown,
      cb: (err: Error | null, addrs?: unknown) => void,
    ) => {
      if (addresses instanceof Error) cb(addresses);
      else cb(null, addresses);
    }) as unknown as typeof dns.lookup);
  }

  function run(lookup: ReturnType<typeof createGuardedLookup>, all: boolean) {
    return new Promise<{
      err: Error | null;
      address: unknown;
      family?: number;
    }>((resolve) =>
      lookup('host.test', { all }, (err, address, family) =>
        resolve({ err, address, family }),
      ),
    );
  }

  it('returns the first public address for single lookups', async () => {
    fakeDns([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800:220:1::1', family: 6 },
    ]);
    await expect(run(createGuardedLookup(false), false)).resolves.toEqual({
      err: null,
      address: '93.184.216.34',
      family: 4,
    });
  });

  it('returns all addresses for happy-eyeballs (all: true) lookups', async () => {
    const list = [
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800:220:1::1', family: 6 },
    ];
    fakeDns(list);
    const result = await run(createGuardedLookup(false), true);
    expect(result.err).toBeNull();
    expect(result.address).toEqual(list);
  });

  it('blocks when ANY resolved address is private (DNS rebinding / split records)', async () => {
    fakeDns([
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.7', family: 4 },
    ]);
    const result = await run(createGuardedLookup(false), false);
    expect(result.err).toBeInstanceOf(BlockedAddressError);
  });

  it('allows private addresses when explicitly enabled', async () => {
    fakeDns([{ address: '10.0.0.7', family: 4 }]);
    const result = await run(createGuardedLookup(true), false);
    expect(result).toMatchObject({ err: null, address: '10.0.0.7' });
  });

  it('passes DNS errors through', async () => {
    fakeDns(
      Object.assign(new Error('getaddrinfo ENOTFOUND host.test'), {
        code: 'ENOTFOUND',
      }),
    );
    const result = await run(createGuardedLookup(false), false);
    expect(result.err?.message).toMatch(/ENOTFOUND/);
  });

  it('fails when DNS returns no addresses', async () => {
    fakeDns([]);
    const result = await run(createGuardedLookup(false), false);
    expect(result.err).toBeInstanceOf(DownloadError);
  });
});

describe('parseRetryAfter', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');

  it.each([
    [undefined, undefined],
    ['', undefined],
    ['soon', undefined],
    ['0', 0],
    ['120', 120_000],
    [' 5 ', 5000],
    ['999999', 3_600_000], // capped at an hour
    ['Thu, 17 Dec 2026 12:00:30 GMT', 30_000],
    ['Thu, 17 Dec 2026 11:00:00 GMT', 0], // in the past → retry now
  ])('%j → %j', (value, expected) => {
    expect(parseRetryAfter(value, now)).toBe(expected);
  });
});
