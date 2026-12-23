import { vi } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Storage } from '@nestjs/storage';
import { connectMcpClient } from '@nestjs/mcp/testing';
import { and, eq, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { CoreModule } from '../../src/core.module.js';
import {
  artistCountries,
  artistProfessions,
  artists,
  artistSources,
  artistStyles,
  artistTranslations,
  countries,
  enrichments,
  imageUploads,
  keywords,
  paintingKeywords,
  paintingMoods,
  paintings,
  paintingTranslations,
} from '../../src/db/schema/index.js';
import { EnrichmentService } from '../../src/enrichment/enrichment.service.js';
import { NOTHING_LEFT } from '../../src/enrichment/enrichment.tools.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { McpServerModule } from '../../src/mcp/mcp-server.module.js';
import { PUBLIC_DISK } from '../../src/storage/storage.config.js';
import { seedCatalog } from '../helpers/catalog.js';
import { getDb, resetState } from '../helpers/services.js';

const LONG = (what: string) => `${what} `.repeat(40).trim();

// The tests write Russian and Dutch too; the default is English only.
vi.hoisted(() => {
  process.env.ENRICH_LOCALES = 'en,nl,ru';
});

describe('Enrichment (Postgres, S3, MCP)', () => {
  let app: INestApplication;
  let enrichment: EnrichmentService;
  let data: Awaited<ReturnType<typeof seedCatalog>>;
  const db = () => getDb(app);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule, McpServerModule],
    }).compile();
    app = await moduleRef.createNestApplication().init();
    enrichment = app.get(EnrichmentService);
    await resetState(app);
    data = await seedCatalog(db());
    // The Pearl's image gets a real 800 px thumbnail to look at.
    const key = `images/${data.images.pearlImage.id}/desktop.test.avif`;
    const avif = await sharp({
      create: { width: 900, height: 1000, channels: 3, background: '#335577' },
    })
      .avif()
      .toBuffer();
    await app.get(Storage).disk(PUBLIC_DISK).put(key, avif);
    await db()
      .update(imageUploads)
      .set({ desktopThumb: key })
      .where(eq(imageUploads.id, data.images.pearlImage.id));
  });

  afterAll(async () => {
    await app?.close();
  });

  it('counts what is left: artists with works, paintings by whether their image is ready', async () => {
    await expect(enrichment.status()).resolves.toEqual({
      artists: { toDo: 2, enriched: 0, claimed: 0, skipped: 0 },
      paintings: {
        toDo: 4,
        enriched: 0,
        claimed: 0,
        skipped: 0,
        waitingForImage: 3,
      },
      novels: { toDo: 0, enriched: 0, claimed: 0, skipped: 0 },
      poems: { toDo: 0, enriched: 0, claimed: 0, skipped: 0 },
      tracks: { toDo: 0, enriched: 0, claimed: 0, skipped: 0 },
    });
  });

  it('hands out each artist once while claimed, and again when the claim runs out', async () => {
    const first = await enrichment.nextArtist();
    expect(first).toMatchObject({
      slug: 'johannes-vermeer',
      names: { en: 'Johannes Vermeer', ru: 'Ян Вермеер' },
      biographies: { en: 'Painter from Delft.' },
      styles: ['baroque'],
      professions: ['painter'],
      ranks: { composer: null, writer: null },
      works: {
        paintings: expect.arrayContaining([
          'Girl with a Pearl Earring',
          'The Milkmaid',
        ]),
        music: [],
        novels: [],
      },
      vocabulary: {
        styles: [
          { slug: 'baroque', en: 'Baroque' },
          { slug: 'ukiyo-e', en: 'Ukiyo-e' },
        ],
      },
    });
    expect(first!.locales.sort()).toEqual(['en', 'nl', 'ru']);
    await expect(enrichment.nextArtist()).resolves.toMatchObject({
      slug: 'katsushika-hokusai',
    });
    // Tolstoy has no works and no rank yet: not an artist to enrich. Ranked as a writer, he is.
    await expect(enrichment.nextArtist()).resolves.toBeUndefined();
    await db()
      .update(artists)
      .set({ writerRank: 1 })
      .where(eq(artists.id, data.artists.tolstoy.id));
    await expect(enrichment.nextArtist()).resolves.toMatchObject({
      slug: 'leo-tolstoy',
      ranks: { writer: 1 },
    });
    await db()
      .update(artists)
      .set({ writerRank: null, enrichClaimedUntil: null })
      .where(eq(artists.id, data.artists.tolstoy.id));
    expect((await enrichment.status()).artists.claimed).toBe(2);

    await db()
      .update(artists)
      .set({ enrichClaimedUntil: sql`now() - interval '1 minute'` })
      .where(eq(artists.id, data.artists.hokusai.id));
    await expect(enrichment.nextArtist()).resolves.toMatchObject({
      slug: 'katsushika-hokusai',
    });
  });

  it('saves a painter by adding, never over what a person or source wrote', async () => {
    const id = data.artists.vermeer.id;
    const result = await enrichment.saveArtist({
      id,
      names: { nl: 'Johannes Vermeer', en: 'Jan Vermeer' },
      biographies: {
        en: LONG('A label is replaced.'),
        ru: LONG('Вермеер жил в Делфте.'),
        nl: LONG('Vermeer woonde in Delft.'),
        de: LONG('Nicht im Katalog.'),
      },
      birthYear: 1600,
      styles: ['baroque', 'made-up'],
      professions: ['painter'],
      countries: ['NL', 'XX'],
      keywords: [{ en: 'light', ru: 'свет', de: 'Licht' }],
    });
    expect(result.saved).toEqual(
      expect.arrayContaining([
        'names.nl',
        'biographies.en',
        'biographies.ru',
        'biographies.nl',
        'styles baroque',
        'countries NL, XX',
        '1 keywords',
      ]),
    );
    expect(result.ignored).toEqual(
      expect.arrayContaining([
        'names.en: the catalog has one',
        'biographies.de: not a language enrichment writes in',
        'birthYear: the catalog has one',
        'styles not in the vocabulary: made-up',
        'country XX: not a country code',
      ]),
    );

    const texts = await db()
      .select()
      .from(artistTranslations)
      .where(eq(artistTranslations.ownerId, id));
    const byLocale = Object.fromEntries(texts.map((t) => [t.locale, t]));
    // "Painter from Delft." was only a label: replaced.
    expect(byLocale.en!.name).toBe('Johannes Vermeer');
    expect(byLocale.en!.biography).toMatch(/^A label is replaced/);
    expect(byLocale.ru!.biography).toMatch(/^Вермеер жил/);
    expect(byLocale.nl).toMatchObject({ name: 'Johannes Vermeer' });
    const [row] = await db().select().from(artists).where(eq(artists.id, id));
    expect(row).toMatchObject({ birthYear: 1632, enrichClaimedUntil: null });
    expect(row!.enrichedAt).toBeInstanceOf(Date);
    const [nl] = await db()
      .select({ iso: countries.isoCode, names: countries.names })
      .from(artistCountries)
      .innerJoin(countries, eq(countries.id, artistCountries.targetId))
      .where(and(eq(artistCountries.ownerId, id), eq(countries.isoCode, 'NL')));
    expect(nl!.names).toMatchObject({
      en: 'Netherlands',
      ru: 'Нидерланды',
      nl: 'Nederland',
    });
    const [light] = await db()
      .select()
      .from(keywords)
      .where(eq(keywords.slug, 'light'));
    expect(light!.names).toEqual({ en: 'light', ru: 'свет' });
    expect(
      await db()
        .select()
        .from(artistStyles)
        .where(eq(artistStyles.ownerId, id)),
    ).toHaveLength(1);
    expect(
      await db()
        .select()
        .from(artistProfessions)
        .where(eq(artistProfessions.ownerId, id)),
    ).toHaveLength(1);
    const log = await db()
      .select()
      .from(enrichments)
      .where(eq(enrichments.artistId, id));
    expect(log).toEqual([expect.objectContaining({ agent: 'claude' })]);
    const [source] = await db()
      .select()
      .from(artistSources)
      .where(
        and(eq(artistSources.ownerId, id), eq(artistSources.source, 'claude')),
      );
    expect(source!.externalId).toBe(id);
  });

  it('rewrites an AI-written text on the next save, and refuses death before birth', async () => {
    const id = data.artists.vermeer.id;
    const result = await enrichment.saveArtist({
      id,
      biographies: { ru: LONG('Новая биография.') },
    });
    expect(result.saved).toEqual(['biographies.ru']);
    const [ru] = await db()
      .select()
      .from(artistTranslations)
      .where(
        and(
          eq(artistTranslations.ownerId, id),
          eq(artistTranslations.locale, 'ru'),
        ),
      );
    expect(ru!.biography).toMatch(/^Новая биография/);

    await db()
      .update(artists)
      .set({ deathYear: null })
      .where(eq(artists.id, id));
    const bad = await enrichment.saveArtist({ id, deathYear: 1500 });
    expect(bad.ignored).toEqual(['years: death before birth']);
    const [row] = await db().select().from(artists).where(eq(artists.id, id));
    expect(row!.deathYear).toBeNull();
  });

  it('hands out the painting whose image is ready, with the image as JPEG', async () => {
    const next = await enrichment.nextPainting();
    expect(next!.painting).toMatchObject({
      slug: 'girl-with-a-pearl-earring',
      titles: {
        en: 'Girl with a Pearl Earring',
        ru: 'Девушка с жемчужной серёжкой',
      },
      descriptions: { en: 'A girl in a turban.' },
      media: { en: 'Oil on canvas' },
      years: { from: 1665, to: 1665, circa: true },
      museum: 'Mauritshuis',
      artists: [{ name: 'Johannes Vermeer', birthYear: 1632 }],
      moods: ['calm'],
      keywords: [{ en: 'Portrait', weight: 1 }],
      credit: 'Mauritshuis',
      vocabulary: {
        moods: expect.arrayContaining([{ slug: 'joyful', en: 'Joyful' }]),
      },
    });
    const meta = await sharp(next!.image!).metadata();
    expect(meta).toMatchObject({ format: 'jpeg', width: 800 });
    // The others have no image ready.
    await expect(enrichment.nextPainting()).resolves.toBeUndefined();
  });

  it('saves a painting: a description where AI may, titles where missing, keywords and moods', async () => {
    const id = data.paintings.pearl.id;
    // A curator's text, not a label: it stays.
    const curated = LONG('A museum curator wrote this.');
    await db()
      .update(paintingTranslations)
      .set({ description: curated })
      .where(
        and(
          eq(paintingTranslations.ownerId, id),
          eq(paintingTranslations.locale, 'en'),
        ),
      );
    const result = await enrichment.savePainting({
      id,
      titles: { nl: 'Meisje met de parel' },
      descriptions: {
        en: LONG('No.'),
        ru: LONG('Девушка в тюрбане.'),
        nl: LONG('Een meisje.'),
      },
      years: { from: 1660, to: 1661, circa: false },
      moods: ['calm', 'joyful'],
      keywords: [
        { names: { en: 'Portrait' }, weight: 9 },
        { names: { en: 'pearl', ru: 'жемчуг' }, weight: 8 },
      ],
    });
    expect(result.ignored).toEqual(
      expect.arrayContaining([
        'descriptions.en: kept the one a person or source wrote',
        'years: the catalog has them already',
      ]),
    );
    const texts = await db()
      .select()
      .from(paintingTranslations)
      .where(eq(paintingTranslations.ownerId, id));
    const byLocale = Object.fromEntries(texts.map((t) => [t.locale, t]));
    expect(byLocale.en!.description).toBe(curated);
    expect(byLocale.ru!.description).toMatch(/^Девушка в тюрбане/);
    expect(byLocale.nl).toMatchObject({ name: 'Meisje met de parel' });
    const weights = await db()
      .select({ slug: keywords.slug, weight: paintingKeywords.weight })
      .from(paintingKeywords)
      .innerJoin(keywords, eq(keywords.id, paintingKeywords.targetId))
      .where(eq(paintingKeywords.ownerId, id));
    // The source's weight stays; the new keyword gets the model's.
    expect(weights.sort((a, b) => a.slug.localeCompare(b.slug))).toEqual([
      { slug: 'pearl', weight: 8 },
      { slug: 'portrait', weight: 1 },
    ]);
    expect(
      await db()
        .select()
        .from(paintingMoods)
        .where(eq(paintingMoods.ownerId, id)),
    ).toHaveLength(2);
    const [row] = await db()
      .select()
      .from(paintings)
      .where(eq(paintings.id, id));
    expect(row).toMatchObject({ yearFrom: 1665, enrichClaimedUntil: null });
  });

  it('skips an item for good, and fails on an unknown one', async () => {
    await enrichment.skip({
      kind: 'artist',
      id: data.artists.hokusai.id,
      reason: 'test',
    });
    const status = await enrichment.status();
    expect(status.artists).toMatchObject({ toDo: 0, enriched: 1, skipped: 1 });
    await expect(
      enrichment.skip({
        kind: 'painting',
        id: data.artists.hokusai.id,
        reason: 'not one',
      }),
    ).rejects.toThrow('No painting');
    await expect(
      enrichment.saveArtist({ id: data.paintings.icon.id }),
    ).rejects.toThrow('No artist');
  });

  describe('over MCP', () => {
    it('lists the tools and prompts, and runs a painting through them', async () => {
      const client = await connectMcpClient(app);
      try {
        const tools = (await client.listTools()).tools
          .map((t) => t.name)
          .sort();
        expect(tools).toEqual([
          'enrichment_status',
          'next_artist_to_enrich',
          'next_novel_to_enrich',
          'next_painting_to_enrich',
          'next_poem_to_enrich',
          'next_track_to_enrich',
          'save_artist_enrichment',
          'save_novel_enrichment',
          'save_painting_enrichment',
          'save_poem_enrichment',
          'save_track_enrichment',
          'skip_enrichment',
        ]);
        const prompt = await client.getPrompt({ name: 'enrich-painting' });
        expect(JSON.stringify(prompt.messages)).toContain(
          'next_painting_to_enrich',
        );

        // Nothing is left: every painter is enriched or skipped.
        const none = await client.callTool({
          name: 'next_artist_to_enrich',
          arguments: {},
        });
        expect(none.content).toEqual([{ type: 'text', text: NOTHING_LEFT }]);

        await db()
          .update(paintings)
          .set({ enrichedAt: null })
          .where(eq(paintings.id, data.paintings.pearl.id));
        const next = await client.callTool({
          name: 'next_painting_to_enrich',
          arguments: {},
        });
        const [facts, image] = next.content as {
          type: string;
          text?: string;
          mimeType?: string;
        }[];
        expect(JSON.parse(facts!.text!)).toMatchObject({
          slug: 'girl-with-a-pearl-earring',
        });
        expect(image).toMatchObject({ type: 'image', mimeType: 'image/jpeg' });

        const invalid = await client.callTool({
          name: 'save_painting_enrichment',
          arguments: { id: data.paintings.pearl.id, moods: ['Not A Slug'] },
        });
        expect(invalid.isError).toBe(true);

        const saved = await client.callTool({
          name: 'save_painting_enrichment',
          arguments: { id: data.paintings.pearl.id, moods: ['dramatic'] },
        });
        expect(saved.isError).toBeFalsy();
        expect(JSON.stringify(saved.content)).toContain('moods dramatic');
      } finally {
        await client.close();
      }
    });
  });
});
