import { createHash } from 'node:crypto';
import dns, { type LookupAddress } from 'node:dns';
import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { isPublicAddress } from './ip-guard.js';
import { BLOCKED_PAUSE_MS, behindFirewall } from './firewall.js';

/** What a download may be: the Accept header sent, and the content types taken. */
export interface MediaRule {
  /** HTTP Accept header, e.g. "image/*". */
  accept: string;
  /** Takes the lowercased media type without parameters. */
  allows(contentType: string): boolean;
  /** Named in errors: "Image is larger than…". */
  noun: string;
  /** Named in errors, with its article: "Not a raster image". */
  description: string;
}

/** Raster images: any image/* except SVG (a document that can carry scripts). */
export const IMAGE_MEDIA: MediaRule = {
  accept: 'image/*',
  allows: (type) => type.startsWith('image/') && type !== 'image/svg+xml',
  noun: 'Image',
  description: 'a raster image',
};

export interface DownloadOptions {
  /** Defaults to IMAGE_MEDIA. */
  media?: MediaRule;
  maxBytes: number;
  /** Deadline for the whole download, redirects and body included. */
  timeoutMs: number;
  maxRedirects: number;
  userAgent: string;
  /** Tests only: skip the public-address check. */
  allowPrivateHosts: boolean;
}

export interface DownloadResult {
  body: Buffer;
  /** Lowercased media type without parameters, e.g. "image/jpeg". */
  contentType: string;
  /** URL after redirects. */
  finalUrl: string;
  /** SHA-256 of the body (hex), computed while streaming. */
  sha256: string;
}

/**
 * `retryable` tells the queue whether another attempt can help
 * (network error, 5xx, 429) or not (404, not an image, too big, blocked address).
 */
export class DownloadError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    /** Server-requested wait before the next attempt (HTTP Retry-After), if any. */
    readonly retryAfterMs?: number,
    /** The HTTP status, when the server answered with an error. */
    readonly status?: number,
  ) {
    super(message);
    this.name = 'DownloadError';
  }
}

export class BlockedAddressError extends DownloadError {
  constructor(host: string) {
    super(`Refusing to download from non-public address (${host})`, false);
    this.name = 'BlockedAddressError';
  }
}

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

/**
 * DNS lookup that refuses non-public addresses. It runs at connect time, for every connection
 * (redirects included), so a hostname can't pass a check and then resolve elsewhere (DNS rebinding).
 */
export function createGuardedLookup(allowPrivateHosts: boolean) {
  return (
    hostname: string,
    options: dns.LookupOptions,
    callback: LookupCallback,
  ): void => {
    dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return callback(err, []);
      const list = addresses as LookupAddress[];
      if (!allowPrivateHosts && list.some((a) => !isPublicAddress(a.address))) {
        return callback(new BlockedAddressError(hostname), []);
      }
      if (options.all) return callback(null, list);
      const [first] = list;
      if (!first)
        return callback(
          new DownloadError(`No address for ${hostname}`, true),
          [],
        );
      callback(null, first.address, first.family);
    });
  };
}

/** Downloads a file (an image by default) from a user-supplied URL with SSRF, size, type and time limits. */
export async function safeDownload(
  url: string,
  options: DownloadOptions,
): Promise<DownloadResult> {
  const media = options.media ?? IMAGE_MEDIA;
  const signal = AbortSignal.timeout(options.timeoutMs);
  let current = new URL(url);

  for (let redirects = 0; ; redirects++) {
    assertAllowedTarget(current, options.allowPrivateHosts);
    const res = await request(current, options, signal);
    const status = res.statusCode ?? 0;

    if (REDIRECT_STATUS.has(status)) {
      res.resume();
      const location = res.headers.location;
      if (!location)
        throw new DownloadError(
          `Redirect (${status}) without a Location header`,
          false,
        );
      if (redirects >= options.maxRedirects) {
        throw new DownloadError(
          `Too many redirects (more than ${options.maxRedirects})`,
          false,
        );
      }
      current = new URL(location, current);
      continue;
    }

    if (status < 200 || status >= 300) {
      res.resume();
      // A firewall's 403 is a block for now: retry once it has passed (the caller pauses the
      // host for every worker).
      const blocked =
        status === 403 &&
        behindFirewall((name) => {
          const value = res.headers[name];
          return Array.isArray(value) ? value[0] : value;
        });
      const retryable = blocked || RETRYABLE_STATUS.has(status);
      const retryAfterMs = blocked
        ? BLOCKED_PAUSE_MS
        : retryable
          ? parseRetryAfter(res.headers['retry-after'])
          : undefined;
      throw new DownloadError(
        `Source responded with HTTP ${status}`,
        retryable,
        retryAfterMs,
        status,
      );
    }

    const contentType = (res.headers['content-type'] ?? '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!media.allows(contentType)) {
      res.resume();
      throw new DownloadError(
        `Not ${media.description} (content-type: ${contentType || 'none'})`,
        false,
      );
    }

    const declared = Number(res.headers['content-length']);
    if (Number.isFinite(declared) && declared > options.maxBytes) {
      res.resume();
      throw tooLarge(options.maxBytes, media);
    }

    const { body, sha256 } = await readBody(
      res,
      options.maxBytes,
      signal,
      media,
    );
    return { body, contentType, finalUrl: current.toString(), sha256 };
  }
}

function assertAllowedTarget(url: URL, allowPrivateHosts: boolean): void {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new DownloadError(`Unsupported protocol ${url.protocol}`, false);
  }
  // IP literals never go through DNS lookup, so check them here.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!allowPrivateHosts && net.isIP(host) && !isPublicAddress(host)) {
    throw new BlockedAddressError(host);
  }
}

function request(
  url: URL,
  options: DownloadOptions,
  signal: AbortSignal,
): Promise<IncomingMessage> {
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.get(url, {
      signal,
      lookup: createGuardedLookup(
        options.allowPrivateHosts,
      ) as unknown as net.LookupFunction,
      headers: {
        'user-agent': options.userAgent,
        accept: (options.media ?? IMAGE_MEDIA).accept,
      },
    });
    req.once('response', resolve);
    req.once('error', (err) => reject(toDownloadError(err, signal)));
  });
}

/**
 * Retry-After is either seconds or an HTTP date. Capped at an hour: a server can't park a job forever.
 * @returns milliseconds, or undefined when absent/invalid
 */
export function parseRetryAfter(
  value: string | undefined,
  now = Date.now(),
): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  const ms = /^\d+$/.test(trimmed)
    ? Number(trimmed) * 1000
    : Date.parse(trimmed) - now;
  if (!Number.isFinite(ms)) return undefined;
  return Math.min(Math.max(ms, 0), MAX_RETRY_AFTER_MS);
}

const MAX_RETRY_AFTER_MS = 60 * 60 * 1000;

function readBody(
  res: IncomingMessage,
  maxBytes: number,
  signal: AbortSignal,
  media: MediaRule,
): Promise<{ body: Buffer; sha256: string }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const hash = createHash('sha256');
    let size = 0;
    let settled = false;
    // Settle exactly once: destroying the stream fires 'aborted'/'error' synchronously,
    // which must not replace the real reason (e.g. "too large" is not retryable).
    const fail = (error: DownloadError) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    res.on('data', (chunk: Buffer) => {
      if (settled) return;
      size += chunk.length;
      if (size > maxBytes) {
        fail(tooLarge(maxBytes, media));
        res.destroy();
        return;
      }
      chunks.push(chunk);
      hash.update(chunk);
    });
    res.once('end', () => {
      if (settled) return;
      settled = true;
      resolve({ body: Buffer.concat(chunks), sha256: hash.digest('hex') });
    });
    res.once('error', (err) => fail(toDownloadError(err, signal)));
    res.once('aborted', () =>
      fail(
        signal.aborted
          ? new DownloadError('Download timed out', true)
          : new DownloadError('Connection closed while downloading', true),
      ),
    );
  });
}

function tooLarge(maxBytes: number, media: MediaRule): DownloadError {
  return new DownloadError(
    `${media.noun} is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`,
    false,
  );
}

function toDownloadError(err: unknown, signal?: AbortSignal): DownloadError {
  if (err instanceof DownloadError) return err;
  if (signal?.aborted) return new DownloadError('Download timed out', true);
  const message = err instanceof Error ? err.message : String(err);
  return new DownloadError(`Download failed: ${message}`, true);
}
