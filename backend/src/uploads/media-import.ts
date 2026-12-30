import { BullModule, InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import {
  Inject,
  Injectable,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type Type,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OnOutboxMessage,
  Outbox,
  type OutboxHandlerContext,
} from '@nestjs/outbox';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import { context, propagation } from '@opentelemetry/api';
import type { Job, Queue } from 'bullmq';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { createHash, randomUUID } from 'node:crypto';
import type { Env } from '../config/env.js';
import {
  DRIZZLE,
  type Database,
  type DbExecutor,
  type Transaction,
} from '../db/db.module.js';
import type {
  audioUploads,
  documentUploads,
  ImageLicense,
} from '../db/schema/index.js';
import { PUBLIC_DISK, RAW_DISK } from '../storage/storage.config.js';
import { HostRateLimiter } from './host-rate-limiter.js';
import {
  failJob,
  readRawFile,
  StoredFileNotFoundError,
  waitForHostSlot,
  type HostSlotData,
} from './import-worker.js';
import {
  DownloadError,
  safeDownload,
  type DownloadOptions,
  type DownloadResult,
  type MediaRule,
} from './safe-download.js';
import { StorageSource } from './storage-source.js';
import { PUBLIC_CACHE_CONTROL } from './uploads.constants.js';
import { UploadsModule, UploadsWorkerModule } from './uploads.module.js';
import { normalizeSourceUrl } from './url-normalize.js';

/**
 * The bytes are not the kind of file expected, or can't be read: another attempt can't help.
 * Each probe throws its own subclass (InvalidAudioError, InvalidDocumentError).
 */
export class InvalidMediaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidMediaError';
  }
}

/** The env settings that are numbers, so a definition can only name those. */
type NumberSetting = {
  [K in keyof Env]-?: Env[K] extends number ? K : never;
}[keyof Env];

/** What every upload row has (see uploadColumns() and storedFileColumns() in the schema). */
export interface UploadRow {
  id: string;
  originalUrl: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  file: string | null;
}

/** The reuse terms a source gives for a file (see rightsColumns() in the schema). */
export interface UploadRights {
  license: ImageLicense;
  credit?: string;
  sourcePageUrl?: string;
}

export interface MediaEnqueueOptions {
  /** Requeue a file whose import failed. */
  retryFailed?: boolean;
  /**
   * Records the file's license, credit and source page unless it already has some. Only for a
   * definition with `rights: true`.
   */
  rights?: UploadRights;
}

/** Files `remove()` deletes at once. */
const REMOVE_BATCH = 10;

/** Job data and outbox payload: the row id under the definition's `idKey`. */
export type MediaJobData = Record<string, unknown> & HostSlotData;

/**
 * Everything that differs between two kinds of imported files (mp3, book file). The rest of the
 * pipeline, from the URL to the public file, is the same and lives in createMediaImport().
 */
export interface MediaImportDefinition<Info extends object> {
  /** PascalCase, names the classes in logs and errors: `Audio` → AudioService. */
  name: string;
  /** The upload table; it must have uploadColumns() and storedFileColumns(). */
  table: object;
  queue: string;
  /** Outbox topic: "queue the import of this file", committed together with the row. */
  topic: string;
  /** Key of the row id in job data and outbox payloads, e.g. `audioId`. */
  idKey: string;
  /** BullMQ deduplication id: one unfinished job per file. */
  dedupId(id: string): string;
  /** Which Content-Types a download may have. */
  media: MediaRule;
  /** The table also has rightsColumns(): enqueueImport accepts `rights`. */
  rights?: boolean;
  settings: {
    maxBytes: NumberSetting;
    timeoutMs: NumberSetting;
    attempts: NumberSetting;
    backoffMs: NumberSetting;
    concurrency: NumberSetting;
  };
  /**
   * Reads what we keep about the file from its bytes.
   * @throws InvalidMediaError (a subclass) when the bytes are not this kind of file
   */
  probe(body: Uint8Array): Promise<Info>;
  /** Public key, versioned by content, e.g. `audio/{id}/track.1a2b3c4d.mp3`. */
  key(id: string, body: Uint8Array, info: Info): string;
  contentType(info: Info): string;
  /** For the log line when a file is ready, e.g. `61.0 s`. */
  describe(info: Info): string;
  /**
   * Optional: what else changes once a file is ready, such as figures copied from it into the
   * rows that use it. The file is ready by then, so a failure is logged, not retried: make it
   * something a command can redo.
   */
  afterReady?(db: Database, id: string, info: Info): Promise<void>;
}

export interface MediaEnqueueResult<Row> {
  item: Row;
  /** A new row was inserted (the URL was not known before). */
  created: boolean;
  /** This call requested an import (the job reaches the queue through the outbox). */
  queued: boolean;
}

export type MediaJobResult<Info> =
  | ({ status: 'ready' } & Info)
  | { status: 'skipped'; reason: 'missing' | 'already-ready' };

/** The public side of the classes createMediaImport() builds. */
export interface MediaRepository<Info, Row> {
  transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T>;
  insertIfAbsent(
    originalUrl: string,
    db?: DbExecutor,
  ): Promise<Row | undefined>;
  findById(id: string): Promise<Row | undefined>;
  findByUrl(originalUrl: string): Promise<Row | undefined>;
  resetFailed(id: string, db?: DbExecutor): Promise<Row | undefined>;
  markProcessing(id: string): Promise<void>;
  markReady(
    id: string,
    data: Info & { contentSha256: string; sizeBytes: number; file: string },
  ): Promise<void>;
  markFailed(id: string, error: string): Promise<void>;
  setRightsIfMissing(id: string, rights: UploadRights): Promise<void>;
}

export interface MediaService<Row> {
  enqueueImport(
    url: string,
    options?: MediaEnqueueOptions,
  ): Promise<MediaEnqueueResult<Row>>;
  findById(id: string): Promise<Row | undefined>;
  requestImport(tx: Transaction, id: string): Promise<void>;
  queueImport(id: string): Promise<boolean>;
  remove(ids: readonly string[]): Promise<number>;
}

export interface MediaRequestedHandler {
  enqueue(
    payload: MediaJobData,
    ctx?: Pick<OutboxHandlerContext, 'message'>,
  ): Promise<void>;
}

export interface MediaDownloader {
  download(url: string): Promise<DownloadResult>;
}

export interface MediaProcessor<Info> extends OnApplicationBootstrap {
  process(
    job: Job<MediaJobData>,
    token?: string,
  ): Promise<MediaJobResult<Info>>;
}

/**
 * One kind of file's pipeline. Typed by these interfaces rather than by the classes
 * themselves: a class made inside a function can't be named in a type when it inherits private
 * members (WorkerHost has some).
 */
export interface MediaImport<Info, Row> {
  Repository: Type<MediaRepository<Info, Row>>;
  Service: Type<MediaService<Row>>;
  RequestedHandler: Type<MediaRequestedHandler>;
  Downloader: Type<MediaDownloader>;
  ImportProcessor: Type<MediaProcessor<Info>>;
  /** Producer side: the queue entry point. Used by the API, the CLI and the worker. */
  Module: Type<unknown>;
  /** Consumer: only loaded by the worker process. */
  WorkerModule: Type<unknown>;
}

const DAY_S = 24 * 60 * 60;
const MAX_ERROR_LENGTH = 1000;
const IMPORT_JOB = 'import';

/** Gives a class from the factory a real name, for logs, errors and Nest's module graph. */
function named<C extends abstract new (...args: never[]) => unknown>(
  cls: C,
  name: string,
): C {
  Object.defineProperty(cls, 'name', { value: name });
  return cls;
}

/** Errors another attempt cannot fix. */
export function isPermanentMediaError(error: unknown): boolean {
  if (error instanceof DownloadError) return !error.retryable;
  return (
    error instanceof InvalidMediaError ||
    error instanceof StoredFileNotFoundError
  );
}

/**
 * Builds the import pipeline of one kind of file, the way images work:
 * 1. `Service.enqueueImport(url)` inserts the row and its outbox message in one transaction;
 * 2. `RequestedHandler` delivers the committed message to the BullMQ queue;
 * 3. `ImportProcessor` (worker) downloads the file or reads it from raw/, checks it with the
 *    definition's probe, stores it as it is under a public, content-versioned key, and marks
 *    the row ready.
 *
 * The classes are made here rather than written once with generics because Nest's decorators
 * (`@Processor(queue)`, `@InjectQueue(queue)`, `@OnOutboxMessage(topic)`) need their values
 * when a class is defined, and each kind of file has its own queue and topic.
 */
export function createMediaImport<Info extends object, Row extends UploadRow>(
  def: MediaImportDefinition<Info>,
): MediaImport<Info, Row> {
  // All upload tables share these columns, so the queries are written against one of them
  // (the same trick as termLink in the catalog: TypeScript can't query a union of tables).
  const table = def.table as typeof documentUploads;
  const asRow = (row: unknown) => row as Row;

  @Injectable()
  class Repository {
    constructor(@Inject(DRIZZLE) readonly db: Database) {}

    /** Runs `work` in one database transaction (commit on success, rollback on throw). */
    transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
      return this.db.transaction(work);
    }

    /** Inserts a pending row; undefined when the URL already exists (unique index). */
    async insertIfAbsent(
      originalUrl: string,
      db: DbExecutor = this.db,
    ): Promise<Row | undefined> {
      const [row] = await db
        .insert(table)
        .values({ originalUrl })
        .onConflictDoNothing({ target: table.originalUrl })
        .returning();
      return row && asRow(row);
    }

    async findById(id: string): Promise<Row | undefined> {
      const [row] = await this.db.select().from(table).where(eq(table.id, id));
      return row && asRow(row);
    }

    async findByUrl(originalUrl: string): Promise<Row | undefined> {
      const [row] = await this.db
        .select()
        .from(table)
        .where(eq(table.originalUrl, originalUrl));
      return row && asRow(row);
    }

    /** failed → pending; returns the row only if it was failed. */
    async resetFailed(
      id: string,
      db: DbExecutor = this.db,
    ): Promise<Row | undefined> {
      const [row] = await db
        .update(table)
        .set({ status: 'pending', error: null })
        .where(and(eq(table.id, id), eq(table.status, 'failed')))
        .returning();
      return row && asRow(row);
    }

    async markProcessing(id: string): Promise<void> {
      await this.db
        .update(table)
        .set({ status: 'processing', error: null })
        .where(eq(table.id, id));
    }

    async markReady(
      id: string,
      data: Info & { contentSha256: string; sizeBytes: number; file: string },
    ): Promise<void> {
      await this.db
        .update(table)
        .set({ ...data, status: 'ready', error: null })
        .where(eq(table.id, id));
    }

    async markFailed(id: string, error: string): Promise<void> {
      await this.db
        .update(table)
        .set({ status: 'failed', error: error.slice(0, MAX_ERROR_LENGTH) })
        .where(eq(table.id, id));
    }

    /** Only for a table with rightsColumns(); a file keeps the first rights it was given. */
    async setRightsIfMissing(id: string, rights: UploadRights): Promise<void> {
      const withRights = def.table as typeof audioUploads;
      await this.db
        .update(withRights)
        .set({
          license: rights.license,
          credit: rights.credit ?? null,
          sourcePageUrl: rights.sourcePageUrl ?? null,
        })
        .where(and(eq(withRights.id, id), isNull(withRights.license)));
    }
  }

  @Injectable()
  class Service {
    private readonly logger = new Logger(`${def.name}Service`);

    constructor(
      readonly repo: Repository,
      @InjectQueue(def.queue) readonly queue: Queue<MediaJobData>,
      readonly outbox: Outbox<Transaction>,
      readonly storageSource: StorageSource,
      @InjectDisk(PUBLIC_DISK) readonly publicDisk: StorageDisk,
    ) {}

    /**
     * Deletes files and their rows. Whatever links a row (a track's audio_id) must be gone
     * first. A file someone put into raw/ stays there; a stored copy is deleted, best effort:
     * a leftover costs storage, not correctness.
     * @returns how many rows were deleted
     */
    async remove(ids: readonly string[]): Promise<number> {
      if (!ids.length) return 0;
      const rows = await this.repo.db
        .delete(table)
        .where(inArray(table.id, [...ids]))
        .returning({ file: table.file, originalUrl: table.originalUrl });
      const keys = rows
        .filter((r) => r.file && !this.storageSource.rawKeyOf(r.originalUrl))
        .map((r) => r.file!);
      // A few at a time: hundreds of deletes at once make the store refuse some.
      let failed = 0;
      for (let i = 0; i < keys.length; i += REMOVE_BATCH) {
        const results = await Promise.allSettled(
          keys
            .slice(i, i + REMOVE_BATCH)
            .map((key) => this.publicDisk.delete(key)),
        );
        failed += results.filter((r) => r.status === 'rejected').length;
      }
      if (failed > 0)
        this.logger.warn(`${failed} ${def.name} file(s) could not be deleted`);
      return rows.length;
    }

    /**
     * Registers a source URL and queues its import. Idempotent: the same (normalized) URL
     * never creates a second row or download. A `failed` file is retried only with
     * `retryFailed`. A URL of a file in our bucket's raw/ area is stored in one canonical form.
     * `rights` records the file's license, credit and source page unless it already has some.
     * @throws InvalidSourceUrlError for malformed / non-http(s) URLs
     */
    async enqueueImport(
      url: string,
      options: MediaEnqueueOptions = {},
    ): Promise<MediaEnqueueResult<Row>> {
      const result = await this.enqueue(url, options);
      const { rights } = options;
      if (!rights) return result;
      if (!def.rights)
        throw new Error(`${def.name} files have no license columns`);
      const item = result.item as Row & { license?: ImageLicense | null };
      if (item.license) return result;
      await this.repo.setRightsIfMissing(item.id, rights);
      return {
        ...result,
        item: {
          ...item,
          license: rights.license,
          credit: rights.credit ?? null,
          sourcePageUrl: rights.sourcePageUrl ?? null,
        },
      };
    }

    private async enqueue(
      url: string,
      options: MediaEnqueueOptions,
    ): Promise<MediaEnqueueResult<Row>> {
      const normalized = normalizeSourceUrl(url);
      const storedKey = this.storageSource.rawKeyOf(normalized);
      const originalUrl =
        storedKey === undefined
          ? normalized
          : this.storageSource.canonicalUrl(storedKey);

      const inserted = await this.repo.transaction(async (tx) => {
        const row = await this.repo.insertIfAbsent(originalUrl, tx);
        if (row) await this.requestImport(tx, row.id);
        return row;
      });
      if (inserted) {
        this.outbox.notify();
        return { item: inserted, created: true, queued: true };
      }

      const existing = await this.repo.findByUrl(originalUrl);
      if (!existing)
        throw new Error(
          `${def.name} for ${originalUrl} disappeared during enqueue`,
        );

      if (existing.status === 'failed' && options.retryFailed) {
        const reset = await this.repo.transaction(async (tx) => {
          const row = await this.repo.resetFailed(existing.id, tx);
          if (row) await this.requestImport(tx, row.id);
          return row;
        });
        if (reset) {
          this.outbox.notify();
          return { item: reset, created: false, queued: true };
        }
      }
      return { item: existing, created: false, queued: false };
    }

    findById(id: string): Promise<Row | undefined> {
      return this.repo.findById(id);
    }

    /** Adds the outbox message inside the caller's transaction, with the trace context. */
    async requestImport(tx: Transaction, id: string): Promise<void> {
      const headers: Record<string, string> = {};
      propagation.inject(context.active(), headers);
      await this.outbox.add(tx, {
        topic: def.topic,
        key: id,
        payload: { [def.idKey]: id },
        headers,
      });
    }

    /**
     * Adds the job with BullMQ deduplication (see ImagesService.queueImport).
     * @returns false when a job for this file was already queued or running
     */
    async queueImport(id: string): Promise<boolean> {
      const jobId = `${id}-${randomUUID()}`;
      const job = await this.queue.add(
        IMPORT_JOB,
        { [def.idKey]: id },
        { jobId, deduplication: { id: def.dedupId(id) } },
      );
      return job.id === jobId;
    }
  }

  /**
   * Delivers committed "import requested" outbox messages to the queue. A repeat delivery is
   * harmless (deduplicated job, ready rows skipped), so no inbox table.
   */
  @Injectable()
  class RequestedHandler {
    constructor(readonly service: Service) {}

    @OnOutboxMessage(def.topic, {
      consumer: `${def.queue}-queue`,
      inbox: false,
    })
    async enqueue(
      payload: MediaJobData,
      ctx?: Pick<OutboxHandlerContext, 'message'>,
    ): Promise<void> {
      const parent = propagation.extract(
        context.active(),
        ctx?.message.headers ?? {},
      );
      const id = String(payload[def.idKey]);
      await context.with(parent, () => this.service.queueImport(id));
    }
  }

  /** safeDownload with this kind's limits; the network rules are shared with images. */
  @Injectable()
  class Downloader {
    readonly options: DownloadOptions;

    constructor(config: ConfigService<Env, true>) {
      this.options = {
        media: def.media,
        maxBytes: config.get(def.settings.maxBytes, { infer: true }),
        timeoutMs: config.get(def.settings.timeoutMs, { infer: true }),
        maxRedirects: config.get('IMAGE_IMPORT_MAX_REDIRECTS', { infer: true }),
        userAgent: config.get('IMAGE_IMPORT_USER_AGENT', { infer: true }),
        allowPrivateHosts: config.get('IMAGE_IMPORT_ALLOW_PRIVATE_HOSTS', {
          infer: true,
        }),
      };
    }

    download(url: string) {
      return safeDownload(url, this.options);
    }
  }

  /**
   * Fetches the file (downloaded, or read from our bucket's raw/ area), checks it with the
   * probe, stores it as it is on the public disk under a content-versioned key, and marks the
   * row ready. A retry writes the same key (same bytes), so it is always safe. A file from
   * raw/ is left where it is.
   */
  @Processor(def.queue)
  class ImportProcessor extends WorkerHost implements OnApplicationBootstrap {
    readonly logger = new Logger(`${def.name}ImportProcessor`);

    constructor(
      readonly repo: Repository,
      readonly downloader: Downloader,
      @InjectDisk(PUBLIC_DISK) readonly publicDisk: StorageDisk,
      @InjectDisk(RAW_DISK) readonly rawDisk: StorageDisk,
      readonly config: ConfigService<Env, true>,
      readonly hostLimiter: HostRateLimiter,
      readonly storageSource: StorageSource,
    ) {
      super();
    }

    onApplicationBootstrap(): void {
      this.worker.concurrency = this.config.get(def.settings.concurrency, {
        infer: true,
      });
    }

    async process(
      job: Job<MediaJobData>,
      token?: string,
    ): Promise<MediaJobResult<Info>> {
      const id = String(job.data[def.idKey]);
      const row = await this.repo.findById(id);
      if (!row) return { status: 'skipped', reason: 'missing' };
      if (row.status === 'ready')
        return { status: 'skipped', reason: 'already-ready' };

      const storedKey = this.storageSource.rawKeyOf(row.originalUrl);
      if (storedKey === undefined)
        await waitForHostSlot(job, token, row.originalUrl, this.hostLimiter);
      await this.repo.markProcessing(id);
      try {
        const body =
          storedKey === undefined
            ? (await this.downloader.download(row.originalUrl)).body
            : await readRawFile(
                this.rawDisk,
                storedKey,
                this.config.get(def.settings.maxBytes, { infer: true }),
                (max) =>
                  new InvalidMediaError(
                    `${def.media.noun} is larger than ${Math.round(max / 1024 / 1024)} MB`,
                  ),
              );
        const info = await def.probe(body);
        const key = def.key(id, body, info);
        await this.publicDisk.put(key, body, {
          contentType: def.contentType(info),
          cacheControl: PUBLIC_CACHE_CONTROL,
        });
        await this.repo.markReady(id, {
          ...info,
          contentSha256: createHash('sha256').update(body).digest('hex'),
          sizeBytes: body.length,
          file: key,
        });
        await def
          .afterReady?.(this.repo.db, id, info)
          .catch((error: unknown) =>
            this.logger.warn(
              `${def.name} ${id} ready, but not its follow-up: ${(error as Error).message}`,
            ),
          );
        this.logger.log(`${def.name} ${id} ready (${def.describe(info)})`);
        return { status: 'ready', ...info };
      } catch (error) {
        return await failJob({
          job,
          error,
          isPermanent: isPermanentMediaError,
          markFailed: (message) => this.repo.markFailed(id, message),
          logger: this.logger,
          label: `${def.name} ${id}`,
        });
      }
    }
  }

  /** Producer side: the queue entry point. Used by the API, the CLI and the worker. */
  @Module({
    imports: [
      UploadsModule, // StorageSource: recognizes files in our bucket's raw/ area
      BullModule.registerQueueAsync({
        name: def.queue,
        inject: [ConfigService],
        useFactory: (config: ConfigService<Env, true>) => ({
          defaultJobOptions: {
            attempts: config.get(def.settings.attempts, { infer: true }),
            backoff: {
              type: 'exponential',
              delay: config.get(def.settings.backoffMs, { infer: true }),
            },
            removeOnComplete: { age: DAY_S, count: 1000 },
            removeOnFail: { age: 7 * DAY_S },
          },
        }),
      }),
    ],
    providers: [Repository, Service, RequestedHandler],
    exports: [Service, Repository, BullModule],
  })
  class ProducerModule {}

  /** Consumer: only loaded by the worker process. */
  @Module({
    // UploadsWorkerModule: one politeness budget per source host, shared with images.
    imports: [ProducerModule, UploadsModule, UploadsWorkerModule],
    providers: [Downloader, ImportProcessor],
  })
  class WorkerModule {}

  return {
    Repository: named(Repository, `${def.name}Repository`),
    Service: named(Service, `${def.name}Service`),
    RequestedHandler: named(
      RequestedHandler,
      `${def.name}ImportRequestedHandler`,
    ),
    Downloader: named(Downloader, `${def.name}Downloader`),
    ImportProcessor: named(ImportProcessor, `${def.name}ImportProcessor`),
    Module: named(ProducerModule, `${def.name}Module`),
    WorkerModule: named(WorkerModule, `${def.name}WorkerModule`),
  };
}
