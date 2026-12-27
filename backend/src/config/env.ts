import { z } from 'zod';

/** "true"/"false"/"1"/"0" → boolean (z.coerce.boolean would turn "false" into true). */
const booleanFromString = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const envObject = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3000),

  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),

  S3_ENDPOINT: z.url(),
  S3_PUBLIC_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(3),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: booleanFromString.default(true),

  /** The site's origin: links in mails, and the one origin allowed to use the session cookie. */
  WEB_ORIGIN: z.url().default('http://localhost:3000'),

  /** smtp: SMTP_URL (Mailpit locally); resend: the Resend API; log: only logged. */
  MAIL_TRANSPORT: z.enum(['smtp', 'resend', 'log']).default('smtp'),
  SMTP_URL: z.url({ protocol: /^smtps?$/ }).default('smtp://localhost:1025'),
  /** `opportunistic` for a local relay without TLS (Mailpit); a real server must offer STARTTLS. */
  SMTP_STARTTLS: z.enum(['required', 'opportunistic']).default('required'),
  /** Empty counts as unset (compose passes an unset variable as ""). */
  RESEND_API_KEY: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  MAIL_FROM: z.string().min(3).default('pagesiq <hello@pagesiq.com>'),

  /** A Google OAuth client (Web application). Without both, there is no Google sign-in. */
  GOOGLE_CLIENT_ID: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  GOOGLE_CLIENT_SECRET: z
    .string()
    .optional()
    .transform((v) => v || undefined),

  /** Temporary protection for admin mutations until real auth exists. */
  ADMIN_API_KEY: z
    .string()
    .min(16, 'ADMIN_API_KEY must be at least 16 characters'),

  IMAGE_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(2),
  IMAGE_IMPORT_MAX_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(200 * 1024 * 1024),
  /** A bigger original is stored as a compressed JPEG copy of at most this size. */
  IMAGE_ORIGINAL_MAX_BYTES: z.coerce
    .number()
    .int()
    .min(64 * 1024)
    .default(5 * 1024 * 1024),
  IMAGE_IMPORT_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  IMAGE_IMPORT_MAX_REDIRECTS: z.coerce.number().int().min(0).max(10).default(3),
  IMAGE_IMPORT_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  /** First retry delay; doubles on every further attempt. */
  IMAGE_IMPORT_BACKOFF_MS: z.coerce.number().int().min(0).default(10_000),
  IMAGE_IMPORT_USER_AGENT: z
    .string()
    .min(1)
    .default('iskusstvo-image-importer/0.1'),
  /** Only for tests/local experiments: allows downloading from private/loopback addresses. */
  IMAGE_IMPORT_ALLOW_PRIVATE_HOSTS: booleanFromString.default(false),
  /** How often the maintenance job re-queues stuck imports. */
  IMAGE_MAINTENANCE_EVERY_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(10 * 60 * 1000),
  /** Downloads per second per source host (be polite to museums and Wikimedia). 0 = unlimited. */
  IMAGE_HOST_RATE_PER_SEC: z.coerce.number().min(0).default(2),
  /**
   * Per-host exceptions, "host=per-second" separated by commas. Wikimedia answers bulk
   * downloads at 2/s with HTTP 429; the Internet Archive serves mp3s of tens of MB; Project
   * Gutenberg asks programs to go slowly (one epub every 2 s); ws-export, Wikisource's shared
   * epub maker on Toolforge, one every 3 s.
   */
  IMAGE_HOST_RATES: z
    .string()
    .default(
      'upload.wikimedia.org=0.5,thumb.wikimedia.org=0.5,archive.org=1,www.gutenberg.org=0.5,ws-export.wmcloud.org=0.33',
    )
    .transform((value, ctx) => {
      const rates: Record<string, number> = {};
      for (const pair of value
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)) {
        const [host, rate] = pair.split('=');
        const perSecond = Number(rate);
        if (!host || !(perSecond >= 0)) {
          ctx.addIssue({
            code: 'custom',
            message: `Bad host rate "${pair}" (want host=per-second)`,
          });
          return z.NEVER;
        }
        rates[host.toLowerCase()] = perSecond;
      }
      return rates;
    }),

  /**
   * Sent to every source API. Wikimedia asks for a way to reach the operator: set it to
   * "iskusstvo-catalog/0.1 (you@example.com)" in .env.
   */
  SCRAPER_USER_AGENT: z.string().min(1).default('iskusstvo-catalog/0.1'),
  SCRAPER_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  /** Attempts per API request (network errors, 429 and 5xx are retried). */
  SCRAPER_HTTP_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(4),
  /** Serve the enrichment MCP server at /mcp. It has no auth: only for a local dev stack. */
  MCP_ENABLED: booleanFromString.default(false),
  /** The languages AI enrichment writes in (texts, names, keywords), among the catalog's. */
  ENRICH_LOCALES: z
    .string()
    .default('en')
    .transform((v) =>
      v
        .split(',')
        .map((l) => l.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().regex(/^[a-z]{2,3}$/)).min(1)),
  SCRAPE_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),

  AUDIO_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(2),
  AUDIO_IMPORT_MAX_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(100 * 1024 * 1024),
  AUDIO_IMPORT_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
  AUDIO_IMPORT_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  /** First retry delay; doubles on every further attempt. */
  AUDIO_IMPORT_BACKOFF_MS: z.coerce.number().int().min(0).default(10_000),

  DOCUMENT_WORKER_CONCURRENCY: z.coerce
    .number()
    .int()
    .min(1)
    .max(32)
    .default(2),
  DOCUMENT_IMPORT_MAX_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(200 * 1024 * 1024),
  DOCUMENT_IMPORT_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(180_000),
  DOCUMENT_IMPORT_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  /** First retry delay; doubles on every further attempt. */
  DOCUMENT_IMPORT_BACKOFF_MS: z.coerce.number().int().min(0).default(10_000),

  /** Run the outbox relay in this process (off for one-shot processes like the CLI). */
  OUTBOX_RELAY_ENABLED: booleanFromString.default(true),
  OUTBOX_POLL_MS: z.coerce.number().int().positive().default(1000),

  /** importImage / reprocessImage calls per minute per client. */
  IMPORT_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(60),

  /** Worker liveness/readiness HTTP port (the worker has no other HTTP server). */
  WORKER_HEALTH_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
});

export const envSchema = envObject.refine(
  (env) => env.MAIL_TRANSPORT !== 'resend' || env.RESEND_API_KEY,
  { path: ['RESEND_API_KEY'], message: 'Required when MAIL_TRANSPORT=resend' },
);

export type Env = z.infer<typeof envSchema>;

/** Validates a raw env record; throws one error listing every invalid variable. */
export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map(
      (i) => `${i.path.join('.')}: ${i.message}`,
    );
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}
