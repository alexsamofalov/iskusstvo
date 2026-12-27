import type { Job, Queue } from 'bullmq';
import { configService } from '../../../test/helpers/env.js';
import { tchaikovsky } from '../../../test/helpers/source-contract.js';
import type { PaintersRepository } from '../painters.repository.js';
import type { RecordingIngestService } from './recording-ingest.service.js';
import { RecordingScrapeProcessor } from './recording-scrape.processor.js';
import type {
  RecordingPage,
  RecordingSource,
  ScrapedRecording,
} from './recording-source.js';
import type { RecordingScrapeJobData } from './recordings.constants.js';

const item = (id: string) =>
  ({ record: { source: 'commons', externalId: id } }) as ScrapedRecording;

function setup(page: RecordingPage, created = (_id: string) => true) {
  const recordingsBy = vi.fn().mockResolvedValue(page);
  const source: RecordingSource = { id: 'commons', recordingsBy };
  const ingest = {
    ingest: vi.fn(async (_c: unknown, i: ScrapedRecording) => ({
      trackId: i.record.externalId,
      created: created(i.record.externalId),
    })),
  };
  const queue = { add: vi.fn() };
  const processor = new RecordingScrapeProcessor(
    [source, { id: 'archive', recordingsBy: vi.fn() }],
    {
      painterRef: vi.fn().mockResolvedValue(tchaikovsky),
      rankedPeople: vi
        .fn()
        .mockResolvedValue([
          { artistId: tchaikovsky.artistId, names: tchaikovsky.names, rank: 6 },
        ]),
    } as unknown as PaintersRepository,
    ingest as unknown as RecordingIngestService,
    queue as unknown as Queue<RecordingScrapeJobData>,
    configService(),
  );
  const run = (
    data: Partial<RecordingScrapeJobData>,
    id = 'rec_commons_a_r0_p0',
  ) =>
    processor.process({
      id,
      data: { source: 'commons', artistId: 'a', remaining: 3, ...data },
    } as Job<RecordingScrapeJobData>);
  return { source, recordingsBy, ingest, queue, run };
}

describe('RecordingScrapeProcessor', () => {
  it('merges the page and queues the next page while recordings are wanted', async () => {
    const { queue, run } = setup({ items: [item('1'), item('2')], next: 'c2' });
    expect(await run({ nextSources: ['archive'] })).toEqual({
      ingested: 2,
      created: 2,
      failed: 0,
      continued: true,
    });
    expect(queue.add).toHaveBeenCalledWith(
      'page',
      expect.objectContaining({
        source: 'commons',
        cursor: 'c2',
        remaining: 1,
        nextSources: ['archive'],
      }),
      { jobId: 'rec_commons_a_r0_p1' },
    );
  });

  it('moves on to the next source when this one has no more', async () => {
    const { queue, run } = setup({ items: [item('1')] });
    await run({ nextSources: ['archive'] });
    expect(queue.add).toHaveBeenCalledWith(
      'page',
      { source: 'archive', artistId: 'a', remaining: 2, nextSources: [] },
      { jobId: 'rec_archive_a_r0_p0' },
    );
  });

  it('counts only new tracks against the limit, and stops at it', async () => {
    const known = setup(
      { items: [item('1'), item('2')], next: 'c2' },
      () => false,
    );
    await known.run({});
    expect(known.queue.add).toHaveBeenCalledWith(
      'page',
      expect.objectContaining({ remaining: 3 }),
      expect.anything(),
    );

    const full = setup({
      items: [item('1'), item('2'), item('3'), item('4')],
      next: 'c2',
    });
    const result = await full.run({ nextSources: ['archive'] });
    expect(full.ingest.ingest).toHaveBeenCalledTimes(3);
    expect(result.continued).toBe(false);
    expect(full.queue.add).not.toHaveBeenCalled();
  });

  it('gives the source the composer with their rank', async () => {
    const { recordingsBy, run } = setup({ items: [] });
    await run({});
    expect(recordingsBy).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: tchaikovsky.slug,
        rank: 6,
        namesakes: [],
      }),
      undefined,
    );
  });

  it('pages past empty pages, but not past five in a row', async () => {
    const empty = setup({ items: [], next: 'c2' });
    await empty.run({ emptyPages: 3 });
    expect(empty.queue.add).toHaveBeenCalledWith(
      'page',
      expect.objectContaining({ cursor: 'c2', emptyPages: 4 }),
      expect.anything(),
    );
    const done = setup({ items: [], next: 'c2' });
    await done.run({ emptyPages: 4, nextSources: ['archive'] });
    expect(done.queue.add).toHaveBeenCalledWith(
      'page',
      expect.objectContaining({ source: 'archive' }),
      { jobId: 'rec_archive_a_r0_p0' },
    );
  });

  it('logs a recording that fails and goes on', async () => {
    const { ingest, run } = setup({ items: [item('1'), item('2')] });
    ingest.ingest.mockRejectedValueOnce(new Error('bad'));
    expect(await run({})).toMatchObject({ ingested: 1, failed: 1 });
  });
});
