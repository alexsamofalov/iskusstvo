import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplicationContext } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { OutboxRelay } from '@nestjs/outbox';
import { sql } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../../src/db/db.module.js';
import { AUDIO_IMPORT_QUEUE } from '../../src/audio/audio.constants.js';
import { DOCUMENT_IMPORT_QUEUE } from '../../src/documents/document.constants.js';
import { IMAGE_IMPORT_QUEUE } from '../../src/images/images.constants.js';

export function getDb(app: INestApplicationContext): Database {
  return app.get<Database>(DRIZZLE);
}

export function getImportQueue(app: INestApplicationContext): Queue {
  return app.get<Queue>(getQueueToken(IMAGE_IMPORT_QUEUE));
}

/** All import jobs (any state) for one image. Job ids are random, so look them up by data. */
export async function jobsFor(
  app: INestApplicationContext,
  imageId: string,
): Promise<Job[]> {
  const jobs = await getImportQueue(app).getJobs([
    'waiting',
    'active',
    'delayed',
    'completed',
    'failed',
  ]);
  return jobs.filter((job) => job?.data?.imageId === imageId);
}

/** A queue, when the app under test registers it. */
function queueOf(
  app: INestApplicationContext,
  name: string,
): Queue | undefined {
  try {
    return app.get<Queue>(getQueueToken(name), { strict: false });
  } catch {
    return undefined;
  }
}

/**
 * Empties the tables and the import queues (test DB / Redis db 1 only).
 * The maintenance queue is left alone: its scheduled job may be running in-process.
 */
export async function resetState(app: INestApplicationContext): Promise<void> {
  const queue = getImportQueue(app);
  // Let in-flight jobs finish first, otherwise the worker can't complete them after obliterate.
  await waitFor(async () => (await queue.getActiveCount()) === 0, {
    what: 'active import jobs to finish',
  });
  await queue.obliterate({ force: true });
  for (const name of [AUDIO_IMPORT_QUEUE, DOCUMENT_IMPORT_QUEUE]) {
    const other = queueOf(app, name);
    if (!other) continue;
    await waitFor(async () => (await other.getActiveCount()) === 0, {
      what: `active ${name} jobs to finish`,
    });
    await other.obliterate({ force: true });
  }
  await getDb(app).execute(
    sql`TRUNCATE image_uploads, audio_uploads, document_uploads, nest_outbox.messages, nest_outbox.dead_letters, nest_outbox.inbox,
      artists, paintings, music_tracks, countries, professions, art_types, styles, keywords,
      music_genres, moods, museums, novels, poems, books,
      users, auth_sessions, auth_oidc_states, auth_email_tokens CASCADE`,
  );
  // `en` is created by the migration and every translation relies on it.
  await getDb(app).execute(sql`DELETE FROM languages WHERE code <> 'en'`);
}

/** Waits until the outbox relay has delivered every committed message (jobs are on the queue). */
export async function drainOutbox(app: INestApplicationContext): Promise<void> {
  const relay = app.get(OutboxRelay);
  await waitFor(
    async () => {
      const stats = await relay.stats();
      return stats.pending === 0 && stats.inFlight === 0;
    },
    { what: 'the outbox relay to deliver all messages' },
  );
}

/** S3 URL as seen from inside the compose network (the public host only resolves on the dev machine). */
export function toInternalS3Url(publicUrl: string): string {
  const pub = (process.env.S3_PUBLIC_ENDPOINT ?? '').replace(/\/+$/, '');
  const internal = (process.env.S3_ENDPOINT ?? '').replace(/\/+$/, '');
  return publicUrl.startsWith(pub)
    ? internal + publicUrl.slice(pub.length)
    : publicUrl;
}

export async function waitFor<T>(
  probe: () => Promise<T | undefined | null | false>,
  { timeoutMs = 20_000, intervalMs = 100, what = 'condition' } = {},
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}
