import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Env } from '../config/env.js';
import { BLOCKED_PAUSE_MS, behindFirewall } from '../uploads/firewall.js';
import { HostRateLimiter } from '../uploads/host-rate-limiter.js';

export { BLOCKED_PAUSE_MS };

export class SourceHttpError extends Error {
  constructor(
    message: string,
    readonly status: number | undefined,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'SourceHttpError';
  }
}

/**
 * The host blocks us for now (a firewall's 403): every job keeps off it for `retryAfterMs`.
 * Not retried in place: the job is parked until then (see PaintingScrapeProcessor).
 */
export class SourceThrottledError extends SourceHttpError {
  constructor(
    message: string,
    status: number | undefined,
    readonly retryAfterMs: number,
  ) {
    super(message, status, false);
    this.name = 'SourceThrottledError';
  }
}

export interface FetchOptions {
  /** Spacing between requests to this host, across all workers (default 1 s). */
  intervalMs?: number;
  headers?: Record<string, string>;
  /** Form-encoded POST body (SPARQL queries are too long for a GET). */
  form?: Record<string, string>;
}

const DEFAULT_INTERVAL_MS = 1000;

/**
 * HTTP for source APIs: our user agent, a deadline, polite spacing per host (shared by every
 * worker through Redis), and retries with backoff for network errors, 429 and 5xx. A 429 or
 * 503 with Retry-After waits as long as the server asks. A firewall's 403 (Cloudflare, Imperva) pauses
 * the host for every worker, and the request fails with SourceThrottledError.
 */
@Injectable()
export class SourceHttp {
  private readonly logger = new Logger(SourceHttp.name);
  /** Who we are, with a contact (SCRAPER_USER_AGENT). */
  readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly attempts: number;

  constructor(
    config: ConfigService<Env, true>,
    private readonly limiter: HostRateLimiter,
  ) {
    this.userAgent = config.get('SCRAPER_USER_AGENT', { infer: true });
    this.timeoutMs = config.get('SCRAPER_TIMEOUT_MS', { infer: true });
    this.attempts = config.get('SCRAPER_HTTP_ATTEMPTS', { infer: true });
  }

  async json<T = unknown>(url: string, options: FetchOptions = {}): Promise<T> {
    const text = await this.text(url, {
      ...options,
      headers: { accept: 'application/json', ...options.headers },
    });
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new SourceHttpError(`Not JSON from ${url}`, undefined, false);
    }
  }

  async text(url: string, options: FetchOptions = {}): Promise<string> {
    return this.withRetries(url, options, async () => {
      const res = await this.respond(url, options, this.timeoutMs);
      return res.text();
    });
  }

  /**
   * A large file as it arrives, decoded as UTF-8: for bulk data dumps that shouldn't sit in
   * memory whole. Only the request is retried; a broken download throws (the job retries).
   *
   * @param timeoutMs for the whole download (default: 10 minutes)
   */
  async *chunks(
    url: string,
    options: FetchOptions & { timeoutMs?: number } = {},
  ): AsyncGenerator<string> {
    const res = await this.withRetries(url, options, () =>
      this.respond(url, options, options.timeoutMs ?? 600_000),
    );
    if (!res.body) return;
    yield* res.body.pipeThrough(new TextDecoderStream());
  }

  private async withRetries<T>(
    url: string,
    options: FetchOptions,
    attemptOnce: () => Promise<T>,
  ): Promise<T> {
    const host = new URL(url).hostname;
    const paused = await this.limiter.pausedFor(host, 'api');
    if (paused > 0)
      throw new SourceThrottledError(
        `${host} is paused for ${Math.round(paused / 1000)} s (it blocked us)`,
        undefined,
        paused,
      );
    for (let attempt = 1; ; attempt++) {
      const wait = await this.limiter.reserve(host, {
        intervalMs: options.intervalMs ?? DEFAULT_INTERVAL_MS,
        scope: 'api',
      });
      if (wait > 0) await sleep(wait);
      try {
        return await attemptOnce();
      } catch (error) {
        const retryable =
          !(error instanceof SourceHttpError) || error.retryable;
        if (!retryable || attempt >= this.attempts) throw error;
        const delay =
          (error as { retryAfterMs?: number }).retryAfterMs ??
          2 ** attempt * 1000;
        this.logger.warn(
          `${(error as Error).message}; retry ${attempt}/${this.attempts - 1} in ${delay} ms`,
        );
        await sleep(delay);
      }
    }
  }

  private async respond(
    url: string,
    options: FetchOptions,
    timeoutMs: number,
  ): Promise<Response> {
    const res = await fetch(url, {
      method: options.form ? 'POST' : 'GET',
      headers: {
        'user-agent': this.userAgent,
        ...(options.form
          ? { 'content-type': 'application/x-www-form-urlencoded' }
          : {}),
        ...options.headers,
      },
      body: options.form ? new URLSearchParams(options.form) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'follow',
    });
    if (res.ok) return res;
    await res.body?.cancel();
    if (res.status === 403 && behindFirewall((n) => res.headers.get(n))) {
      await this.limiter.pause(new URL(url).hostname, BLOCKED_PAUSE_MS, 'api');
      throw new SourceThrottledError(
        `HTTP 403 from ${url} (blocked by its firewall)`,
        403,
        BLOCKED_PAUSE_MS,
      );
    }
    const retryable = res.status === 429 || res.status >= 500;
    const error = new SourceHttpError(
      `HTTP ${res.status} from ${url}`,
      res.status,
      retryable,
    );
    const retryAfter = Number(res.headers.get('retry-after'));
    if (retryable && retryAfter > 0)
      Object.assign(error, { retryAfterMs: Math.min(retryAfter, 600) * 1000 });
    throw error;
  }
}
