import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { and, eq, sql } from 'drizzle-orm';
import { CoreModule } from '../../src/core.module.js';
import {
  enrichments,
  keywords,
  musicTrackTranslations,
  novelKeywords,
  novelMoods,
  novels,
  novelSources,
  novelTranslations,
  poems,
} from '../../src/db/schema/index.js';
import { EnrichmentService } from '../../src/enrichment/enrichment.service.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { McpServerModule } from '../../src/mcp/mcp-server.module.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedLiterature } from '../helpers/literature.js';
import { seedMusic } from '../helpers/music.js';
import { getDb, resetState } from '../helpers/services.js';

const LONG = (what: string) => `${what} `.repeat(40).trim();

/** Novels, poems and music: what a run is shown and what a save may change. English only. */
describe('Enrichment of novels, poems and music (Postgres)', () => {
  let app: INestApplication;
  let enrichment: EnrichmentService;
  let literature: Awaited<ReturnType<typeof seedLiterature>>;
  let music: Awaited<ReturnType<typeof seedMusic>>;
  const db = () => getDb(app);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule, McpServerModule],
    }).compile();
    app = await moduleRef.createNestApplication().init();
    enrichment = app.get(EnrichmentService);
    await resetState(app);
    const catalog = await seedCatalog(db());
    literature = await seedLiterature(db(), catalog);
    music = await seedMusic(db(), catalog);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('counts novels, poems and pieces of music to do', async () => {
    const status = await enrichment.status();
    expect(status.novels).toEqual({
      toDo: 3,
      enriched: 0,
      claimed: 0,
      skipped: 0,
    });
    expect(status.poems.toDo).toBe(2);
    expect(status.tracks.toDo).toBe(3);
    // Tolstoy is credited with novels and music: an artist to enrich now.
    expect(status.artists.toDo).toBe(3);
  });

  it('hands out a novel with its author and language, to write in English', async () => {
    const claimed = [
      await enrichment.nextWork('novel'),
      await enrichment.nextWork('novel'),
      await enrichment.nextWork('novel'),
    ];
    expect(claimed.map((n) => n!.slug).sort()).toEqual([
      'anna-karenina',
      'dutch-novel',
      'war-and-peace',
    ]);
    await expect(enrichment.nextWork('novel')).resolves.toBeUndefined();
    const war = claimed.find((n) => n!.slug === 'war-and-peace')!;
    expect(war).toMatchObject({
      titles: { en: 'War and Peace', ru: 'Война и мир' },
      years: { from: 1863, to: 1869, circa: false },
      artists: [{ name: 'Лев Толстой' }], // his only name in the seed
      originalLanguage: 'ru',
      locales: ['en'],
      vocabulary: {
        moods: expect.arrayContaining(['calm']),
      },
    });
    expect(war).not.toHaveProperty('text');
  });

  it('shows a poem with its English text', async () => {
    const poem = await enrichment.work('poem', literature.poems.wavePoem.id);
    expect(poem.text).toEqual({
      language: 'en',
      text: 'The wave rises,\nthe wave falls.',
    });
    const folk = await enrichment.work('poem', literature.poems.folkPoem.id);
    expect(folk).not.toHaveProperty('text');
  });

  it('shows a piece of music with its album, genres and length', async () => {
    await expect(
      enrichment.work('track', music.tracks.waltz.id),
    ).resolves.toMatchObject({
      album: 'At Yasnaya Polyana',
      genres: ['Classical'],
      durationSeconds: null,
      artists: [{ name: 'Лев Толстой' }], // his only name in the seed
    });
    await expect(
      enrichment.work('track', music.tracks.waveTrack.id),
    ).resolves.toMatchObject({ album: null, durationSeconds: 61 });
  });

  it('saves a novel in English only, and records it', async () => {
    const id = literature.novels.warAndPeace.id;
    const result = await enrichment.saveWork('novel', {
      id,
      titles: { en: 'War & Peace' },
      descriptions: {
        en: LONG('An epic of Russia in the Napoleonic wars.'),
        ru: LONG('Эпопея.'),
      },
      moods: ['dramatic', 'gloomy'],
      keywords: [{ names: { en: 'napoleonic wars', ru: 'войны' }, weight: 9 }],
    });
    expect(result.saved).toEqual([
      'descriptions.en',
      'moods dramatic',
      '1 keywords',
    ]);
    expect(result.ignored).toEqual([
      'titles.en: the catalog has one',
      'descriptions.ru: not a language enrichment writes in',
      'moods not in the vocabulary: gloomy',
    ]);
    const [en] = await db()
      .select()
      .from(novelTranslations)
      .where(
        and(
          eq(novelTranslations.ownerId, id),
          eq(novelTranslations.locale, 'en'),
        ),
      );
    expect(en!.description).toMatch(/^An epic of Russia/);
    const [ru] = await db()
      .select()
      .from(novelTranslations)
      .where(
        and(
          eq(novelTranslations.ownerId, id),
          eq(novelTranslations.locale, 'ru'),
        ),
      );
    expect(ru!.description).toBe('Роман-эпопея о войне 1812 года.');
    expect(
      await db().select().from(novelMoods).where(eq(novelMoods.ownerId, id)),
    ).toHaveLength(1); // dramatic; gloomy is no mood of the catalog
    const [row] = await db().select().from(novels).where(eq(novels.id, id));
    expect(row!.enrichedAt).not.toBeNull();
    expect(row!.enrichClaimedUntil).toBeNull();
    const [saved] = await db()
      .select()
      .from(enrichments)
      .where(eq(enrichments.novelId, id));
    expect(saved).toMatchObject({ agent: 'claude', artistId: null });
    const sources = await db()
      .select({ source: novelSources.source })
      .from(novelSources)
      .where(eq(novelSources.ownerId, id));
    expect(sources.map((s) => s.source)).toContain('claude');
    expect((await enrichment.status()).novels.enriched).toBe(1);
  });

  it('takes off a keyword it sent before, never one a source gave', async () => {
    const id = literature.novels.warAndPeace.id;
    const result = await enrichment.saveWork('novel', {
      id,
      removeKeywords: ['napoleonic-wars', 'sea', 'nope'],
    });
    expect(result.saved).toEqual(['removed keyword napoleonic-wars']);
    expect(result.ignored).toEqual([
      'removeKeywords sea: a source gave it, it stays',
      'removeKeywords nope: not on this item',
    ]);
    const left = await db()
      .select({ en: sql<string>`${keywords.names} ->> 'en'` })
      .from(novelKeywords)
      .innerJoin(keywords, eq(keywords.id, novelKeywords.targetId))
      .where(eq(novelKeywords.ownerId, id));
    expect(left.map((k) => k.en)).toContain('Sea');
    expect(left.map((k) => k.en)).not.toContain('napoleonic wars');
  });

  it('takes the keyword an item has under a name, not a homonym', async () => {
    const id = literature.novels.warAndPeace.id;
    const [goddess, planet] = await db()
      .insert(keywords)
      .values([
        { slug: 'venus-q47652', names: { en: 'Venus' } },
        { slug: 'venus', names: { en: 'Venus' } },
      ])
      .returning();
    await db()
      .insert(novelKeywords)
      .values({ ownerId: id, targetId: goddess!.id, weight: 5 });
    await enrichment.saveWork('novel', {
      id,
      keywords: [{ names: { en: 'venus' }, weight: 8 }],
    });
    const links = await db()
      .select()
      .from(novelKeywords)
      .where(eq(novelKeywords.ownerId, id));
    const ids = links.map((l) => l.targetId);
    expect(ids).toContain(goddess!.id);
    expect(ids).not.toContain(planet!.id);
  });

  it('describes a piece of music, keeping what a person wrote', async () => {
    const result = await enrichment.saveWork('track', {
      id: music.tracks.waltz.id,
      descriptions: { en: LONG('A short waltz for piano.') },
      years: { from: 1850, to: 1850, circa: false },
    });
    expect(result.saved).toEqual(['descriptions.en']);
    expect(result.ignored).toEqual(['years: the catalog has them already']);
    const [en] = await db()
      .select()
      .from(musicTrackTranslations)
      .where(
        and(
          eq(musicTrackTranslations.ownerId, music.tracks.waltz.id),
          eq(musicTrackTranslations.locale, 'en'),
        ),
      );
    expect(en!.description).toMatch(/^A short waltz/);
    await expect(
      enrichment.saveWork('poem', { id: music.tracks.waltz.id }),
    ).rejects.toThrow('No poem');
  });

  it('skips a poem, and offers it again', async () => {
    const id = literature.poems.folkPoem.id;
    await enrichment.skip({ kind: 'poem', id, reason: 'nothing known' });
    const [row] = await db().select().from(poems).where(eq(poems.id, id));
    expect(row!.enrichSkippedReason).toBe('nothing known');
    expect((await enrichment.status()).poems.skipped).toBe(1);
    await expect(enrichment.unskip('poem')).resolves.toBe(1);
    await expect(
      enrichment.skip({ kind: 'track', id, reason: 'x' }),
    ).rejects.toThrow('No track');
  });
});
