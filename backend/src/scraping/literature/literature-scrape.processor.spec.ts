import type { Job, Queue } from 'bullmq';
import { configService } from '../../../test/helpers/env.js';
import type { PaintersRepository } from '../painters.repository.js';
import type { LiteratureIngestService } from './literature-ingest.service.js';
import { LiteratureScrapeProcessor } from './literature-scrape.processor.js';
import type { LiteratureSource, ScrapedEdition } from './literature-source.js';
import type { LiteratureScrapeJobData } from './literature.constants.js';
import type { WriterWorks } from './writer-works.js';

const pushkin = {
  artistId: 'a',
  slug: 'alexander-pushkin',
  wikidataId: 'Q7200',
  names: { en: 'Alexander Pushkin' },
  birthYear: 1799,
  deathYear: 1837,
  sourceIds: {},
};

const edition = (id: string) =>
  ({ record: { source: 'wikisource', externalId: id } }) as ScrapedEdition;

function setup(recorded: string[], gone = false) {
  const editionsBy = vi
    .fn()
    .mockResolvedValue({ items: [edition('en:The Sail')] });
  const source: LiteratureSource = { id: 'wikisource', editionsBy };
  const ingest = {
    ingest: vi
      .fn()
      .mockResolvedValue({ bookId: null, workId: 'p', created: true }),
    saveLanguages: vi.fn(),
  };
  const works = {
    languagesOf: vi.fn().mockResolvedValue([{ code: 'ru', name: 'Russian' }]),
  };
  const processor = new LiteratureScrapeProcessor(
    [source],
    {
      painterRef: vi.fn().mockResolvedValue(gone ? undefined : pushkin),
      languagesOf: vi.fn().mockResolvedValue(recorded),
    } as unknown as PaintersRepository,
    ingest as unknown as LiteratureIngestService,
    works as unknown as WriterWorks,
    { add: vi.fn() } as unknown as Queue<LiteratureScrapeJobData>,
    configService(),
  );
  const run = () =>
    processor.process({
      id: 'lit_wikisource_a_r0_p0',
      data: { source: 'wikisource', artistId: 'a', remaining: 5 },
    } as Job<LiteratureScrapeJobData>);
  return { editionsBy, ingest, works, run };
}

describe('LiteratureScrapeProcessor', () => {
  it('gives the source the writer with their recorded languages', async () => {
    const { editionsBy, ingest, works, run } = setup(['ru']);
    expect(await run()).toMatchObject({ ingested: 1, created: 1 });
    expect(editionsBy).toHaveBeenCalledWith(
      { ...pushkin, languages: [{ code: 'ru', name: '' }] },
      undefined,
    );
    expect(works.languagesOf).not.toHaveBeenCalled();
    expect(ingest.ingest).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'alexander-pushkin' }),
      edition('en:The Sail'),
    );
  });

  it("looks a writer's languages up on Wikidata once, and records them", async () => {
    const { editionsBy, ingest, works, run } = setup([]);
    await run();
    expect(works.languagesOf).toHaveBeenCalledWith('Q7200');
    expect(ingest.saveLanguages).toHaveBeenCalledWith('a', [
      { code: 'ru', name: 'Russian' },
    ]);
    expect(editionsBy).toHaveBeenCalledWith(
      { ...pushkin, languages: [{ code: 'ru', name: 'Russian' }] },
      undefined,
    );
  });

  it('skips a writer who is gone', async () => {
    const { editionsBy, run } = setup([], true);
    expect(await run()).toMatchObject({ ingested: 0 });
    expect(editionsBy).not.toHaveBeenCalled();
  });
});
