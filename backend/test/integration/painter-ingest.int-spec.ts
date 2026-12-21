import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq, sql } from 'drizzle-orm';
import { CoreModule } from '../../src/core.module.js';
import {
  artistCountries,
  artistImages,
  artistProfessions,
  artistRelations,
  artists,
  artistSources,
  artistStyles,
  artistTranslations,
  countries,
  styles,
} from '../../src/db/schema/index.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { TermsWriter } from '../../src/scraping/ingest/terms.writer.js';
import type { PainterDetails } from '../../src/scraping/painters/painter-details.js';
import { PainterIngestService } from '../../src/scraping/painters/painter-ingest.service.js';
import { PaintersRepository } from '../../src/scraping/painters.repository.js';
import { seedCatalog } from '../helpers/catalog.js';
import { getDb, resetState } from '../helpers/services.js';

const vanGogh: PainterDetails = {
  qid: 'Q5582',
  names: {
    en: 'Vincent van Gogh',
    ru: 'Винсент Ван Гог',
    xx: 'not a catalog language',
  },
  birthYear: 1853,
  deathYear: 1890,
  countries: [
    {
      wikidataId: 'Q55',
      isoCode: 'NL',
      names: { en: 'Netherlands', ru: 'Нидерланды' },
    },
  ],
  professions: [{ wikidataId: 'Q1028181', names: { en: 'painter' } }],
  movements: [{ wikidataId: 'Q166713', names: { en: 'Post-Impressionism' } }],
  genres: [{ wikidataId: 'Q191163', names: { en: 'landscape art' } }],
  portrait: {
    url: 'https://upload.wikimedia.org/vg.jpg',
    license: 'pd',
    credit: 'Vincent van Gogh',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:vg.jpg',
  },
  sources: [
    {
      source: 'wikidata',
      externalId: 'Q5582',
      url: 'https://www.wikidata.org/wiki/Q5582',
    },
    {
      source: 'wikipedia',
      externalId: 'en:Vincent van Gogh',
      url: 'https://en.wikipedia.org/x',
    },
  ],
  teachers: [],
  influencedBy: ['Q41264'],
  sitelinks: 268,
};

describe('PainterIngestService (Postgres)', () => {
  let app: INestApplicationContext;
  let ingest: PainterIngestService;
  let data: Awaited<ReturnType<typeof seedCatalog>>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule],
      providers: [TermsWriter, PainterIngestService, PaintersRepository],
    }).compile();
    app = await moduleRef.init();
    ingest = app.get(PainterIngestService);
    await resetState(app);
    data = await seedCatalog(getDb(app));
  });

  afterAll(async () => {
    await app?.close();
  });

  const db = () => getDb(app);

  it('creates a painter with names, facts, terms, sources, rank and portrait', async () => {
    const { artistId, created } = await ingest.ingest(vanGogh, {
      rank: 3,
      popularity: 268,
    });
    expect(created).toBe(true);
    const [row] = await db()
      .select()
      .from(artists)
      .where(eq(artists.id, artistId));
    expect(row).toMatchObject({
      slug: 'vincent-van-gogh',
      wikidataId: 'Q5582',
      birthYear: 1853,
      deathYear: 1890,
      topRank: 3,
      popularity: 268,
    });
    const names = await db()
      .select()
      .from(artistTranslations)
      .where(eq(artistTranslations.ownerId, artistId));
    expect(names.map((n) => n.locale).sort()).toEqual(['en', 'ru']);

    // The Netherlands is new (the seed has Japan and Russia): created with its ISO code.
    const [nl] = await db()
      .select({ id: countries.id, iso: countries.isoCode })
      .from(artistCountries)
      .innerJoin(countries, eq(countries.id, artistCountries.targetId))
      .where(eq(artistCountries.ownerId, artistId));
    expect(nl?.iso).toBe('NL');
    const [style] = await db()
      .select({ slug: styles.slug })
      .from(artistStyles)
      .innerJoin(styles, eq(styles.id, artistStyles.targetId))
      .where(eq(artistStyles.ownerId, artistId));
    expect(style?.slug).toBe('post-impressionism');
    const professions = await db()
      .select()
      .from(artistProfessions)
      .where(eq(artistProfessions.ownerId, artistId));
    expect(professions).toHaveLength(1);
    const sources = await db()
      .select({ source: artistSources.source })
      .from(artistSources)
      .where(eq(artistSources.ownerId, artistId));
    expect(sources.map((s) => s.source).sort()).toEqual([
      'wikidata',
      'wikipedia',
    ]);
    const images = await db()
      .select()
      .from(artistImages)
      .where(eq(artistImages.artistId, artistId));
    expect(images).toHaveLength(1);
  });

  it('drops a scraped country that no longer exists, keeping the others', async () => {
    const historic = { wikidataId: 'Q170072', names: { en: 'Dutch Republic' } };
    const withHistoric = {
      ...vanGogh,
      countries: [...vanGogh.countries, historic],
    };
    const { artistId } = await ingest.ingest(withHistoric);
    const linked = async () =>
      (
        await db()
          .select({ en: sql<string>`${countries.names}->>'en'` })
          .from(artistCountries)
          .innerJoin(countries, eq(countries.id, artistCountries.targetId))
          .where(eq(artistCountries.ownerId, artistId))
      )
        .map((r) => r.en)
        .sort();
    expect(await linked()).toEqual(['Dutch Republic', 'Netherlands']);
    await ingest.ingest(vanGogh);
    expect(await linked()).toEqual(['Netherlands']);
  });

  it('matches an existing country by ISO code instead of making another', async () => {
    const before = await db()
      .select({ n: sql<number>`count(*)::int` })
      .from(countries);
    await ingest.ingest({
      ...vanGogh,
      qid: 'Q5586',
      names: { en: 'Hokusai pupil' },
      countries: [
        {
          wikidataId: 'Q17',
          isoCode: 'JP',
          names: { en: 'Japan', de: 'Japan' },
        },
      ],
      portrait: undefined,
      sources: [],
    });
    const after = await db()
      .select({ n: sql<number>`count(*)::int` })
      .from(countries);
    expect(after[0]!.n).toBe(before[0]!.n);
  });

  it('is safe to repeat and keeps facts already there', async () => {
    const again = await ingest.ingest(
      { ...vanGogh, birthYear: 1000 },
      { rank: 4, popularity: 270 },
    );
    expect(again.created).toBe(false);
    const [row] = await db()
      .select()
      .from(artists)
      .where(eq(artists.id, again.artistId));
    expect(row).toMatchObject({ birthYear: 1853, topRank: 4 });
    const images = await db()
      .select()
      .from(artistImages)
      .where(eq(artistImages.artistId, again.artistId));
    expect(images).toHaveLength(1);
  });

  it('merges into a painter added by hand, matched by the slug of their name', async () => {
    const { artistId, created } = await ingest.ingest({
      ...vanGogh,
      qid: 'Q5598',
      names: { en: 'Katsushika Hokusai' },
      birthYear: 1760,
      deathYear: 1849,
      portrait: undefined,
      sources: [],
    });
    expect(created).toBe(false);
    expect(artistId).toBe(data.artists.hokusai.id);
  });

  it('links relations between painters it has, skipping the others', async () => {
    const linked = await ingest.linkRelations([
      { artist: 'Q5582', related: 'Q41264', kind: 'influence' },
      { artist: 'Q5582', related: 'Q999999', kind: 'teacher' },
      { artist: 'Q5582', related: 'Q5582', kind: 'teacher' },
    ]);
    expect(linked).toBe(1);
    const rows = await db()
      .select()
      .from(artistRelations)
      .where(eq(artistRelations.relatedArtistId, data.artists.vermeer.id));
    expect(rows.some((r) => r.kind === 'influence')).toBe(true);
    expect(
      await ingest.linkRelations([
        { artist: 'Q5582', related: 'Q41264', kind: 'influence' },
      ]),
    ).toBe(0);
  });

  it('lists the ranked painters to scrape, best first', async () => {
    const repo = app.get(PaintersRepository);
    const [vg] = await db()
      .select()
      .from(artists)
      .where(eq(artists.wikidataId, 'Q5582'));
    await db()
      .update(artists)
      .set({ topRank: 1 })
      .where(eq(artists.id, data.artists.vermeer.id));
    expect(await repo.painterIds()).toEqual([data.artists.vermeer.id, vg!.id]);
    expect(await repo.painterIds(undefined, 1)).toEqual([
      data.artists.vermeer.id,
    ]);
    expect(await repo.painterIds(['Q5582'])).toEqual([vg!.id]);
  });

  it('takes painters off the list who are no longer on it', async () => {
    await app.get(PaintersRepository).clearRanksExcept(['Q41264']);
    const [row] = await db()
      .select()
      .from(artists)
      .where(eq(artists.wikidataId, 'Q5582'));
    expect(row?.topRank).toBeNull();
  });

  it('ranks a composer on their own list, leaving the painter rank alone', async () => {
    const tchaikovsky = {
      ...vanGogh,
      qid: 'Q7315',
      names: { en: 'Pyotr Ilyich Tchaikovsky' },
      birthYear: 1840,
      deathYear: 1893,
      portrait: undefined,
      sources: [],
      influencedBy: [],
    };
    const { artistId } = await ingest.ingest(tchaikovsky, {
      rank: 7,
      popularity: 150,
      list: 'composers',
    });
    const row = async () =>
      (await db().select().from(artists).where(eq(artists.id, artistId)))[0];
    expect(await row()).toMatchObject({ composerRank: 7, topRank: null });

    const repo = app.get(PaintersRepository);
    await repo.clearRanksExcept([], 'painters');
    expect((await row())?.composerRank).toBe(7);
    await repo.clearRanksExcept([], 'composers');
    expect((await row())?.composerRank).toBeNull();
  });
});
