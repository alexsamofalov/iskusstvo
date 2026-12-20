import type { Job, Queue } from 'bullmq';
import { UnrecoverableError } from 'bullmq';
import { configService } from '../../test/helpers/env.js';
import type { PaintingIngestService } from './ingest/painting-ingest.service.js';
import type { PaintersRepository } from './painters.repository.js';
import { PaintingScrapeProcessor } from './painting-scrape.processor.js';
import type { PaintingSource } from './painting-source.js';
import type { PainterRef, ScrapedPainting } from './scraped.js';
import type { PaintingScrapeJobData } from './scraping.constants.js';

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

function setup(pages: { items: ScrapedPainting[]; next?: string }[]) {
  const paintingsBy = vi.fn(
    async (_p: PainterRef, cursor?: string) => pages[Number(cursor ?? 0)]!,
  );
  const source: PaintingSource = {
    id: 'fake',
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
  const processor = new PaintingScrapeProcessor(
    [source],
    painters as unknown as PaintersRepository,
    ingest as unknown as PaintingIngestService,
    queue as unknown as Queue<PaintingScrapeJobData>,
    configService(),
  );
  return { paintingsBy, painters, ingest, queue, processor };
}

const job = (
  data: Partial<PaintingScrapeJobData>,
  id = `fake_${ARTIST}_r0_p0`,
) =>
  ({
    id,
    data: { source: 'fake', artistId: ARTIST, remaining: 10, ...data },
  }) as Job<PaintingScrapeJobData>;

describe('PaintingScrapeProcessor', () => {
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

  it('fails for good on an unknown source', async () => {
    const { processor } = setup([]);
    await expect(
      processor.process(job({ source: 'nope' })),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });
});
