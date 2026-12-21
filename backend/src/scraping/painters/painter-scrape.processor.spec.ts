import type { Job } from 'bullmq';
import type { PainterDetails } from './painter-details.js';
import type { PainterDetailsService } from './painter-details.service.js';
import type { PainterIngestService } from './painter-ingest.service.js';
import { PainterScrapeProcessor } from './painter-scrape.processor.js';

const details = (qid: string, sitelinks = 10) =>
  ({ qid, sitelinks }) as PainterDetails;

function setup() {
  const detailsService = {
    fetch: vi.fn().mockResolvedValue([details('Q1', 0), details('Q2', 99)]),
    catalogLocales: vi.fn().mockResolvedValue(['en']),
    relations: vi
      .fn()
      .mockResolvedValue([{ artist: 'Q1', related: 'Q2', kind: 'teacher' }]),
  };
  const ingest = {
    ingest: vi
      .fn()
      .mockResolvedValueOnce({ artistId: 'a', created: true })
      .mockRejectedValueOnce(new Error('boom')),
    linkRelations: vi.fn().mockResolvedValue(1),
  };
  const processor = new PainterScrapeProcessor(
    detailsService as unknown as PainterDetailsService,
    ingest as unknown as PainterIngestService,
  );
  return { processor, detailsService, ingest };
}

const job = (name: string, data: unknown) => ({ name, data }) as Job<never>;

describe('PainterScrapeProcessor', () => {
  it('merges a batch with its ranks, counting failures', async () => {
    const { processor, ingest } = setup();
    const result = await processor.process(
      job('batch', {
        painters: [
          { qid: 'Q1', rank: 1, popularity: 50 },
          { qid: 'Q2', rank: 2, popularity: 40 },
          { qid: 'Q3', rank: 3, popularity: 30 },
        ],
      }),
    );
    expect(result).toEqual({ merged: 1, created: 1, failed: 1 });
    // No live count from Wikidata: the ranking's count stays.
    expect(ingest.ingest).toHaveBeenCalledWith(details('Q1', 0), {
      rank: 1,
      popularity: 50,
    });
    expect(ingest.ingest).toHaveBeenCalledWith(details('Q2', 99), {
      rank: 2,
      popularity: 99,
    });
  });

  it('links relations in batches of 50', async () => {
    const { processor, detailsService } = setup();
    const qids = Array.from({ length: 60 }, (_, i) => `Q${i}`);
    await expect(
      processor.process(job('relations', { qids })),
    ).resolves.toEqual({ linked: 2 });
    expect(detailsService.relations).toHaveBeenCalledTimes(2);
  });

  it('refuses an unknown job', async () => {
    const { processor } = setup();
    await expect(processor.process(job('nope', {}))).rejects.toThrow(
      'Unknown job',
    );
  });
});
