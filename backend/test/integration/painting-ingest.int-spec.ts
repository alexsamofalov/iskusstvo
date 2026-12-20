import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq, sql } from 'drizzle-orm';
import { CoreModule } from '../../src/core.module.js';
import {
  imageUploads,
  keywords,
  museums,
  paintingArtists,
  paintingKeywords,
  paintings,
  paintingSources,
  paintingStyles,
  paintingTranslations,
  styles,
} from '../../src/db/schema/index.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { PaintingIngestService } from '../../src/scraping/ingest/painting-ingest.service.js';
import { TermsWriter } from '../../src/scraping/ingest/terms.writer.js';
import { PaintersRepository } from '../../src/scraping/painters.repository.js';
import type {
  PainterRef,
  ScrapedPainting,
} from '../../src/scraping/scraped.js';
import { seedCatalog } from '../helpers/catalog.js';
import { getDb, resetState } from '../helpers/services.js';

const fromWikidata: ScrapedPainting = {
  record: {
    source: 'wikidata',
    externalId: 'Q167605',
    url: 'https://www.wikidata.org/wiki/Q167605',
  },
  sameAs: [{ source: 'rijksmuseum', externalId: 'SK-A-2344' }],
  wikidataId: 'Q167605',
  titles: {
    en: 'The Milkmaid',
    ru: 'Молочница',
    de: 'Dienstmagd mit Milchkrug',
  },
  descriptions: { en: 'painting by Johannes Vermeer' },
  media: { en: 'oil paint on canvas' },
  years: { from: 1657, to: 1658, circa: true },
  widthCm: 41,
  heightCm: 45.5,
  museum: {
    wikidataId: 'Q190804',
    names: { en: 'Rijksmuseum', ru: 'Рейксмюсеум' },
    country: { wikidataId: 'Q55', names: { en: 'Netherlands' } },
  },
  styles: [{ wikidataId: 'Q37853', names: { en: 'Baroque', ru: 'Барокко' } }],
  keywords: [
    { wikidataId: 'Q1047337', names: { en: 'genre art' }, weight: 8 },
    { wikidataId: 'Q8495', names: { en: 'milk', ru: 'Молоко' }, weight: 4 },
  ],
  image: {
    url: 'https://upload.wikimedia.org/milkmaid.jpg',
    license: 'pd',
    credit: 'Rijksmuseum',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Milkmaid.jpg',
  },
};

const fromMuseum: ScrapedPainting = {
  record: {
    source: 'rijksmuseum',
    externalId: 'SK-A-2344',
    url: 'https://id.rijksmuseum.nl/200107928',
  },
  titles: { en: 'The Milkmaid' },
  media: { en: 'Oil on canvas', nl: 'Olieverf op doek' },
  widthCm: 41,
  heightCm: 45.4,
  inventoryNumber: 'SK-A-2344',
  keywords: [{ wikidataId: 'Q8495', names: { en: 'milk' }, weight: 7 }],
  image: { url: 'https://iiif.example.org/milkmaid.jpg', license: 'cc0' },
};

describe('PaintingIngestService (Postgres)', () => {
  let app: INestApplicationContext;
  let ingest: PaintingIngestService;
  let painter: PainterRef;
  let data: Awaited<ReturnType<typeof seedCatalog>>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule],
      providers: [TermsWriter, PaintingIngestService, PaintersRepository],
    }).compile();
    app = await moduleRef.init();
    ingest = app.get(PaintingIngestService);
    await resetState(app);
    data = await seedCatalog(getDb(app));
    // A fresh painter: the seeded Milkmaid has no Wikidata id, so ingest makes a new one.
    painter = (await app
      .get(PaintersRepository)
      .painterRef(data.artists.vermeer.id))!;
  });

  afterAll(async () => {
    await app?.close();
  });

  const db = () => getDb(app);
  const count = async (table: typeof paintings | typeof paintingSources) =>
    (
      await db()
        .select({ n: sql<number>`count(*)::int` })
        .from(table)
    )[0]!.n;

  it('creates a painting with its texts, facts, links, sources and image', async () => {
    const before = await count(paintings);
    const result = await ingest.ingest(painter, fromWikidata, false);
    expect(result).toMatchObject({ created: true, imageQueued: true });
    expect(await count(paintings)).toBe(before + 1);

    const [row] = await db()
      .select()
      .from(paintings)
      .where(eq(paintings.id, result.paintingId));
    expect(row).toMatchObject({
      slug: 'the-milkmaid-johannes-vermeer',
      wikidataId: 'Q167605',
      yearFrom: 1657,
      yearTo: 1658,
      yearCirca: true,
      widthCm: 41,
      heightCm: 45.5,
      inventoryNumber: null,
    });

    const texts = await db()
      .select()
      .from(paintingTranslations)
      .where(eq(paintingTranslations.ownerId, result.paintingId));
    // "de" is not a catalog language: dropped.
    expect(texts.map((t) => t.locale).sort()).toEqual(['en', 'ru']);
    expect(texts.find((t) => t.locale === 'en')).toMatchObject({
      name: 'The Milkmaid',
      description: 'painting by Johannes Vermeer',
      medium: 'oil paint on canvas',
    });

    const [museum] = await db()
      .select()
      .from(museums)
      .where(eq(museums.id, row!.museumId!));
    expect(museum).toMatchObject({
      slug: 'rijksmuseum',
      wikidataId: 'Q190804',
    });
    expect(museum!.countryId).not.toBeNull();

    // The seeded "baroque" style gains its Wikidata id and Russian name.
    const [baroque] = await db()
      .select()
      .from(styles)
      .where(eq(styles.slug, 'baroque'));
    expect(baroque).toMatchObject({ wikidataId: 'Q37853' });
    expect(baroque!.names).toMatchObject({ ru: 'Барокко' });
    const linkedStyles = await db()
      .select()
      .from(paintingStyles)
      .where(eq(paintingStyles.ownerId, result.paintingId));
    expect(linkedStyles.map((s) => s.targetId)).toEqual([baroque!.id]);

    const credits = await db()
      .select()
      .from(paintingArtists)
      .where(eq(paintingArtists.workId, result.paintingId));
    expect(credits).toEqual([
      { workId: result.paintingId, artistId: painter.artistId, position: 0 },
    ]);

    const sources = await db()
      .select({
        source: paintingSources.source,
        externalId: paintingSources.externalId,
      })
      .from(paintingSources)
      .where(eq(paintingSources.ownerId, result.paintingId));
    expect(sources).toEqual(
      expect.arrayContaining([
        { source: 'wikidata', externalId: 'Q167605' },
        { source: 'rijksmuseum', externalId: 'SK-A-2344' },
      ]),
    );

    const [image] = await db()
      .select()
      .from(imageUploads)
      .where(eq(imageUploads.id, row!.imageId!));
    expect(image).toMatchObject({
      originalUrl: 'https://upload.wikimedia.org/milkmaid.jpg',
      license: 'pd',
      credit: 'Rijksmuseum',
      sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:Milkmaid.jpg',
    });
  });

  it('merges the museum record into the same painting; the museum wins for its facts', async () => {
    const paintingsBefore = await count(paintings);
    const result = await ingest.ingest(painter, fromMuseum, true);
    expect(result).toMatchObject({ created: false, imageQueued: false });
    expect(await count(paintings)).toBe(paintingsBefore);

    const [row] = await db()
      .select()
      .from(paintings)
      .where(eq(paintings.id, result.paintingId));
    expect(row).toMatchObject({
      wikidataId: 'Q167605',
      heightCm: 45.4,
      inventoryNumber: 'SK-A-2344',
    });
    const [image] = await db()
      .select()
      .from(imageUploads)
      .where(eq(imageUploads.id, row!.imageId!));
    expect(image!.originalUrl).toBe(
      'https://upload.wikimedia.org/milkmaid.jpg',
    );

    const texts = await db()
      .select()
      .from(paintingTranslations)
      .where(eq(paintingTranslations.ownerId, result.paintingId));
    expect(texts.find((t) => t.locale === 'en')!.medium).toBe('Oil on canvas');
    // nl is a catalog language, but there is no Dutch title: no Dutch row is made up.
    expect(texts.some((t) => t.locale === 'nl')).toBe(false);

    const [milk] = await db()
      .select()
      .from(keywords)
      .where(eq(keywords.wikidataId, 'Q8495'));
    const [link] = await db()
      .select()
      .from(paintingKeywords)
      .where(eq(paintingKeywords.targetId, milk!.id));
    expect(link!.weight).toBe(7);
  });

  it('is idempotent', async () => {
    const before = [await count(paintings), await count(paintingSources)];
    const again = await ingest.ingest(painter, fromWikidata, false);
    expect(again.created).toBe(false);
    expect([await count(paintings), await count(paintingSources)]).toEqual(
      before,
    );
    // A weaker source never lowers a weight or overwrites the museum's medium.
    const texts = await db()
      .select()
      .from(paintingTranslations)
      .where(eq(paintingTranslations.ownerId, again.paintingId));
    expect(texts.find((t) => t.locale === 'en')!.medium).toBe('Oil on canvas');
  });

  it('never imports an image that is not public domain or CC0, and keeps a taken slug apart', async () => {
    const result = await ingest.ingest(
      painter,
      {
        record: { source: 'met', externalId: '1' },
        titles: { en: 'The Milkmaid' },
        image: {
          url: 'https://example.org/copyrighted.jpg',
          license: 'cc-by' as never,
        },
      },
      true,
    );
    expect(result).toMatchObject({ created: true, imageQueued: false });
    const [row] = await db()
      .select()
      .from(paintings)
      .where(eq(paintings.id, result.paintingId));
    expect(row).toMatchObject({
      slug: 'the-milkmaid-johannes-vermeer-met-1',
      imageId: null,
    });
  });
});
