import type { Job, Queue } from 'bullmq';
import { DelayedError, UnrecoverableError } from 'bullmq';
import { configService } from '../../test/helpers/env.js';
import type { PaintingIngestService } from './ingest/painting-ingest.service.js';
import type { PaintersRepository } from './painters.repository.js';
import { MAX_THROTTLED_DELAYS } from './park-throttled.js';
import { PaintingScrapeProcessor } from './painting-scrape.processor.js';
import { SourceThrottledError } from './source-http.js';
import type { PaintingSource } from './painting-source.js';
import type { PainterRef, ScrapedPainting } from './scraped.js';
import type { PaintingScrapeJobData } from './scraping.constants.js';
import type { WikidataClient } from './wikidata/wikidata.client.js';

const ARTIST = '0193f000-0000-7000-8000-0000000000aa';
const painter: PainterRef = {
  artistId: ARTIST,
  slug: 'vincent-van-gogh',
  wikidataId: 'Q5582',
  names: { en: 'Vincent van Gogh' },
  birthYear: 1853,
  deathYear: 1890,
  sourceIds: {},
};
const item = (id: string): ScrapedPainting => ({
  record: { source: 'fake', externalId: id },
  titles: { en: `Painting ${id}` },
});

function setup(
  pages: { items: ScrapedPainting[]; next?: string }[],
  sourceId = 'fake',
) {
  const paintingsBy = vi.fn(
    async (_p: PainterRef, cursor?: string) => pages[Number(cursor ?? 0)]!,
  );
  const source: PaintingSource = {
    id: sourceId,
    authoritative: true,
    paintingsBy,
  };
  const painters = { painterRef: vi.fn().mockResolvedValue(painter) };
  const ingest = {
    ingest: vi.fn().mockResolvedValue({
      paintingId: 'x',
      created: true,
      imageQueued: false,
    }),
  };
  const queue = { add: vi.fn() };
  const wikidata = {
    itemsByExternalId: vi.fn().mockResolvedValue(new Map([['2', 'Q22']])),
    itemsByInventoryNumber: vi
      .fn()
      .mockResolvedValue(new Map([['inv-4', 'Q44']])),
  };
  const processor = new PaintingScrapeProcessor(
    [source],
    painters as unknown as PaintersRepository,
    ingest as unknown as PaintingIngestService,
    queue as unknown as Queue<PaintingScrapeJobData>,
    configService(),
    wikidata as unknown as WikidataClient,
  );
  return { paintingsBy, painters, ingest, queue, wikidata, processor };
}

const job = (
  data: Partial<PaintingScrapeJobData>,
  id = `fake_${ARTIST}_r0_p0`,
) =>
  ({
    id,
    data: { source: 'fake', artistId: ARTIST, remaining: 10, ...data },
  }) as Job<PaintingScrapeJobData>;

const parkable = (data: Partial<PaintingScrapeJobData>) => {
  const base = job(data);
  const moveToDelayed = vi.fn(async (_at: number, _token?: string) => {});
  const updateData = vi.fn(async (d: PaintingScrapeJobData) => {
    base.data = d;
  });
  return Object.assign(base, { moveToDelayed, updateData });
};

describe('PaintingScrapeProcessor', () => {
  it('parks the job while its source blocks us, without using an attempt', async () => {
    const { processor, paintingsBy } = setup([]);
    paintingsBy.mockRejectedValue(
      new SourceThrottledError('blocked', 403, 900_000),
    );
    const j = parkable({ throttledDelays: 2 });
    const before = Date.now();
    await expect(processor.process(j, 'token-1')).rejects.toBeInstanceOf(
      DelayedError,
    );
    expect(j.data.throttledDelays).toBe(3);
    const [until, token] = j.moveToDelayed.mock.calls[0]!;
    expect(until).toBeGreaterThanOrEqual(before + 900_000);
    expect(token).toBe('token-1');
  });

  it('fails as usual after too many blocks, or outside a worker', async () => {
    const { processor, paintingsBy } = setup([]);
    const blocked = new SourceThrottledError('blocked', 403, 900_000);
    paintingsBy.mockRejectedValue(blocked);
    await expect(
      processor.process(
        parkable({ throttledDelays: MAX_THROTTLED_DELAYS }),
        'token-1',
      ),
    ).rejects.toBe(blocked);
    await expect(processor.process(parkable({}))).rejects.toBe(blocked);
  });

  it('merges a page as authoritative and queues the next one with what is left', async () => {
    const { processor, ingest, queue } = setup([
      { items: [item('1'), item('2')], next: '1' },
    ]);
    await expect(processor.process(job({ remaining: 5 }))).resolves.toEqual({
      ingested: 2,
      created: 2,
      imagesQueued: 0,
      failed: 0,
      continued: true,
    });
    expect(ingest.ingest).toHaveBeenCalledWith(painter, item('1'), true);
    expect(queue.add).toHaveBeenCalledWith(
      'page',
      { source: 'fake', artistId: ARTIST, cursor: '1', remaining: 3 },
      { jobId: `fake_${ARTIST}_r0_p1` },
    );
  });

  it('stops at the painter limit and at the last page', async () => {
    const { processor, ingest, queue } = setup([
      { items: [item('1'), item('2'), item('3')], next: '1' },
    ]);
    const result = await processor.process(job({ remaining: 2 }));
    expect(result).toMatchObject({ ingested: 2, continued: false });
    expect(ingest.ingest).toHaveBeenCalledTimes(2);
    expect(queue.add).not.toHaveBeenCalled();

    const last = setup([{ items: [item('1')] }]);
    expect(await last.processor.process(job({}))).toMatchObject({
      continued: false,
    });
  });

  it('keeps the run tag of a forced run in the next job id', async () => {
    const { processor, queue } = setup([{ items: [item('1')], next: '1' }]);
    await processor.process(job({}, `fake_${ARTIST}_rabc_p3`));
    expect(queue.add.mock.calls[0][2]).toEqual({
      jobId: `fake_${ARTIST}_rabc_p4`,
    });
  });

  it('skips a painting that fails to merge and goes on', async () => {
    const { processor, ingest } = setup([{ items: [item('1'), item('2')] }]);
    ingest.ingest.mockRejectedValueOnce(new Error('bad record'));
    expect(await processor.process(job({}))).toMatchObject({
      ingested: 1,
      failed: 1,
    });
  });

  it('does nothing for a painter that no longer exists', async () => {
    const { processor, painters, paintingsBy } = setup([
      { items: [item('1')] },
    ]);
    painters.painterRef.mockResolvedValue(undefined);
    expect(await processor.process(job({}))).toMatchObject({ ingested: 0 });
    expect(paintingsBy).not.toHaveBeenCalled();
  });

  it('gives a museum’s records the Wikidata items that hold their ids', async () => {
    const linked = { ...item('3'), wikidataId: 'Q3' };
    const museum = { wikidataId: 'Q239303', names: { en: 'AIC' } };
    const numbered = (id: string) => ({
      ...item(id),
      museum,
      inventoryNumber: `inv-${id}`,
    });
    const { ingest, wikidata, processor } = setup(
      [{ items: [item('1'), item('2'), linked, numbered('4'), numbered('5')] }],
      'artic',
    );
    await processor.process(job({ source: 'artic' }, `artic_${ARTIST}_r0_p0`));
    expect(wikidata.itemsByExternalId).toHaveBeenCalledWith('P4610', [
      '1',
      '2',
      '4',
      '5',
    ]);
    // Still unlinked and numbered: by inventory number in the museum.
    expect(wikidata.itemsByInventoryNumber).toHaveBeenCalledWith('Q239303', [
      'inv-4',
      'inv-5',
    ]);
    expect(
      ingest.ingest.mock.calls.map((c) => (c[1] as ScrapedPainting).wikidataId),
    ).toEqual([undefined, 'Q22', 'Q3', 'Q44', undefined]);
  });

  it('goes on without Wikidata ids when the lookup fails, and skips it for other sources', async () => {
    const failing = setup([{ items: [item('1')] }], 'artic');
    failing.wikidata.itemsByExternalId.mockRejectedValue(new Error('timeout'));
    await failing.processor.process(
      job({ source: 'artic' }, `artic_${ARTIST}_r0_p0`),
    );
    expect(failing.ingest.ingest).toHaveBeenCalledTimes(1);

    const other = setup([{ items: [item('1')] }]);
    await other.processor.process(job({}));
    expect(other.wikidata.itemsByExternalId).not.toHaveBeenCalled();
  });

  it('fails for good on an unknown source', async () => {
    const { processor } = setup([]);
    await expect(
      processor.process(job({ source: 'nope' })),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });
});
