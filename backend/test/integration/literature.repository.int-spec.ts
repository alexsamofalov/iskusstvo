import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CatalogModule } from '../../src/catalog/catalog.module.js';
import { LiteratureRepository } from '../../src/catalog/literature/literature.repository.js';
import { CoreModule } from '../../src/core.module.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedLiterature } from '../helpers/literature.js';
import { getDb, resetState } from '../helpers/services.js';
import { LookupsRepository } from '../../src/catalog/lookups/lookups.repository.js';
import { ArtistsRepository } from '../../src/catalog/artists/artists.repository.js';

describe('LiteratureRepository (Postgres)', () => {
  let app: INestApplicationContext;
  let literature: LiteratureRepository;
  let catalog: Awaited<ReturnType<typeof seedCatalog>>;
  let data: Awaited<ReturnType<typeof seedLiterature>>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule, CatalogModule],
    }).compile();
    app = await moduleRef.init();
    literature = app.get(LiteratureRepository);
    await resetState(app);
    catalog = await seedCatalog(getDb(app));
    data = await seedLiterature(getDb(app), catalog);
  });

  afterAll(async () => {
    await app?.close();
  });

  const slugs = (items: { slug: string }[]) => items.map((i) => i.slug);

  it('localizes titles: requested locale, else English, else the slug', async () => {
    expect(
      await literature.findBySlug('novel', 'war-and-peace', 'ru'),
    ).toMatchObject({
      title: 'Война и мир',
      description: 'Роман-эпопея о войне 1812 года.',
      languageCode: 'ru',
      yearFrom: 1863,
      yearTo: 1869,
    });
    expect(
      (await literature.findBySlug('novel', 'war-and-peace', 'de'))?.title,
    ).toBe('War and Peace');
    expect(
      (await literature.findBySlug('novel', 'dutch-novel', 'ru'))?.title,
    ).toBe('dutch-novel');
    expect(await literature.findBySlug('poem', 'the-wave', 'en')).toMatchObject(
      { title: 'The Wave', yearCirca: true },
    );
    // Each kind reads its own tables.
    expect(
      await literature.findBySlug('poem', 'war-and-peace', 'en'),
    ).toBeUndefined();
  });

  it('lists newest first and pages by id', async () => {
    const page1 = await literature.list('novel', { first: 2, locale: 'en' });
    expect(slugs(page1.items)).toEqual(['dutch-novel', 'anna-karenina']);
    expect(page1.hasNextPage).toBe(true);
    const page2 = await literature.list('novel', {
      first: 2,
      after: page1.items[1].id,
      locale: 'en',
    });
    expect(slugs(page2.items)).toEqual(['war-and-peace']);
    expect(page2.hasNextPage).toBe(false);
  });

  it.each([
    [{ artist: 'leo-tolstoy' }, ['anna-karenina', 'war-and-peace']],
    [{ artist: 'katsushika-hokusai' }, []],
    [{ style: 'baroque' }, ['dutch-novel']],
    [{ keyword: 'waves' }, ['war-and-peace']],
    [{ language: 'nl' }, ['dutch-novel']],
    [{ language: 'ru' }, ['anna-karenina', 'war-and-peace']],
    [{ yearFrom: 1870 }, ['anna-karenina']],
    [{ yearTo: 1865 }, ['war-and-peace']],
    [
      { artist: 'leo-tolstoy', yearFrom: 1800, yearTo: 1870 },
      ['war-and-peace'],
    ],
  ])('filters novels by %o', async (filter, expected) => {
    const page = await literature.list('novel', {
      first: 10,
      filter,
      locale: 'en',
    });
    expect(slugs(page.items)).toEqual(expected);
  });

  it.each([
    [{}, ['folk-poem', 'the-wave']],
    [{ artist: 'katsushika-hokusai' }, ['the-wave']],
    [{ style: 'ukiyo-e' }, ['the-wave']],
    [{ language: 'ru' }, ['folk-poem']],
  ])('filters poems by %o', async (filter, expected) => {
    const page = await literature.list('poem', {
      first: 10,
      filter,
      locale: 'en',
    });
    expect(slugs(page.items)).toEqual(expected);
  });

  it('worksByArtist: earliest first, localized, [] for none', async () => {
    const { tolstoy, vermeer } = catalog.artists;
    const novels = await literature.worksByArtist(
      'novel',
      [tolstoy.id, vermeer.id],
      'ru',
    );
    expect(novels.get(tolstoy.id)?.map((w) => w.title)).toEqual([
      'Война и мир',
      'Анна Каренина',
    ]);
    expect(novels.get(tolstoy.id)?.[0]).not.toHaveProperty('artistId');
    expect(novels.get(vermeer.id)).toEqual([]);
    const poems = await literature.worksByArtist('poem', [tolstoy.id], 'en');
    expect(slugs(poems.get(tolstoy.id)!)).toEqual(['the-wave']);
  });

  it('artistsByWork: in credit order, for any kind of work', async () => {
    const { wavePoem, folkPoem } = data.poems;
    const byPoem = await app
      .get(ArtistsRepository)
      .artistsByWork('poem', [wavePoem.id, folkPoem.id], 'en');
    expect(slugs(byPoem.get(wavePoem.id)!)).toEqual([
      'katsushika-hokusai',
      'leo-tolstoy',
    ]);
    expect(byPoem.get(folkPoem.id)).toEqual([]);
  });

  it('keywordsBy novel, styles through termsBy, languagesByCode', async () => {
    const { warAndPeace, anna, dutch } = data.novels;
    const kw = await app
      .get(LookupsRepository)
      .keywordsBy('novel', [warAndPeace.id, anna.id]);
    expect(kw.get(warAndPeace.id)).toEqual([
      { slug: 'waves', names: { en: 'Waves', ru: 'Волны' }, weight: 3 },
      { slug: 'sea', names: { en: 'Sea' }, weight: 1 },
    ]);
    expect(kw.get(anna.id)).toEqual([]);

    const st = await app
      .get(LookupsRepository)
      .termsBy('novelStyles', [dutch.id]);
    expect(slugs(st.get(dutch.id)!)).toEqual(['baroque']);

    const langs = await app
      .get(LookupsRepository)
      .languagesByCode(['ru', 'xx']);
    expect(langs.get('ru')).toEqual({
      code: 'ru',
      names: { en: 'Russian', ru: 'Русский' },
    });
    expect(langs.has('xx')).toBe(false);
  });

  it('filters novels and poems by mood', async () => {
    const novels = await literature.list('novel', {
      first: 10,
      filter: { mood: 'calm' },
      locale: 'en',
    });
    expect(novels.items.map((w) => w.id)).toEqual([data.novels.anna.id]);
    const poems = await literature.list('poem', {
      first: 10,
      filter: { mood: 'dramatic' },
      locale: 'en',
    });
    expect(poems.items.map((w) => w.id)).toEqual([data.poems.wavePoem.id]);
  });

  it('textsByPoem: the original first, then translations; one language on request', async () => {
    const { wavePoem, folkPoem } = data.poems;
    const all = await literature.textsByPoem([wavePoem.id, folkPoem.id]);
    expect(all.get(wavePoem.id)).toEqual([
      {
        languageCode: 'en',
        text: 'The wave rises,\nthe wave falls.',
        isOriginal: true,
      },
      {
        languageCode: 'ru',
        text: 'Волна встаёт,\nволна уходит.',
        isOriginal: false,
      },
    ]);
    expect(all.get(folkPoem.id)).toEqual([]);

    const ru = await literature.textsByPoem([wavePoem.id], 'ru');
    expect(ru.get(wavePoem.id)?.map((t) => t.languageCode)).toEqual(['ru']);
  });
});
