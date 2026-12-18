import { BullModule } from '@nestjs/bullmq';
import { BullMQOtel } from 'bullmq-otel';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { OutboxModule, OutboxStorage } from '@nestjs/outbox';
import { fromDrizzle, PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { StorageModule } from '@nestjs/storage';
import { parseEnv, type Env } from './config/env.js';
import { redisConnectionFromUrl } from './config/redis.js';
import { DbModule, DRIZZLE, type Database } from './db/db.module.js';
import { createStorageOptions } from './storage/storage.config.js';

/** Infrastructure shared by every entry point: API, worker and CLI. */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: parseEnv }),
    DbModule,
    StorageModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createStorageOptions,
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        connection: redisConnectionFromUrl(
          config.get('REDIS_URL', { infer: true }),
        ),
        // Trace context travels inside the job: one trace from the API request through the
        // outbox and queue into the worker. A no-op unless the OTel SDK is running (src/otel.ts).
        telemetry: new BullMQOtel({
          tracerName: 'iskusstvo.queues',
          meterName: 'iskusstvo.queues',
        }),
      }),
    }),
    // Transactional outbox: a DB write and "please do X" commit together, then the relay
    // delivers X with retries. Here X is "put the import job on the BullMQ queue", which can't
    // join a Postgres transaction on its own (see ImageImportRequestedHandler).
    OutboxModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        relay: {
          enabled: config.get('OUTBOX_RELAY_ENABLED', { infer: true }),
          pollInterval: config.get('OUTBOX_POLL_MS', { infer: true }),
        },
        retry: { attempts: 20, backoff: { delay: '1s', maxDelay: '1m' } },
      }),
    }),
  ],
  providers: [
    {
      // Messages live in Postgres (schema nest_outbox) so they commit with our rows.
      // Its tables come from our own migration (drizzle/0002_outbox.sql), so the store
      // only checks the schema version at startup instead of migrating it.
      provide: PostgresOutboxStore,
      inject: [DRIZZLE, OutboxStorage],
      useFactory: (db: Database, storage: OutboxStorage) =>
        new PostgresOutboxStore(
          { executor: fromDrizzle(db), migrate: false },
          storage,
        ),
    },
  ],
})
export class CoreModule {}
