import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CatalogModule } from '../../src/catalog/catalog.module.js';
import { CoreModule } from '../../src/core.module.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { seedCatalog } from '../helpers/catalog.js';
import { getDb, resetState } from '../helpers/services.js';
import { MediaRepository } from '../../src/catalog/media/media.repository.js';
import { PaintingsRepository } from '../../src/catalog/paintings/paintings.repository.js';
import { LookupsRepository } from '../../src/catalog/lookups/lookups.repository.js';
import { ArtistsRepository } from '../../src/catalog/artists/artists.repository.js';

describe('Artist, painting, lookup and media repositories (Postgres)', () => {
  let app: INestApplicationContext;
  let artistsRepo: ArtistsRepository;
  let paintingsRepo: PaintingsRepository;
  let lookups: LookupsRepository;
  let media: MediaRepository;
  let data: Awaited<ReturnType<typeof seedCatalog>>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule, CatalogModule],
    }).compile();
    app = await moduleRef.init();
    artistsRepo = app.get(ArtistsRepository);
    paintingsRepo = app.get(PaintingsRepository);
    lookups = app.get(LookupsRepository);
    media = app.get(MediaRepository);
    await resetState(app);
    data = await seedCatalog(getDb(app));
  });

  afterAll(async () => {
    await app?.close();
  });

  const slugs = (items: { slug: string }[]) => items.map((i) => i.slug);

  describe('translations', () => {
    it('returns the requested locale', async () => {
      const artist = await artistsRepo.findArtistBySlug(
        'johannes-vermeer',
        'ru',
      );
      expect(artist).toMatchObject({
        name: 'Ян Вермеер',
        birthYear: 1632,
        deathYear: 1675,
      });
    });

    it('falls back to English, field by field', async () => {
      // ru has a name but no biography: the biography comes from en.
      expect(
        await artistsRepo.findArtistBySlug('johannes-vermeer', 'ru'),
      ).toMatchObject({ biography: 'Painter from Delft.' });
      // No de translation at all: everything from en.
      expect(
        await artistsRepo.findArtistBySlug('katsushika-hokusai', 'de'),
      ).toMatchObject({ name: 'Katsushika Hokusai', biography: null });
    });

    it('falls back to the slug when there is neither the locale nor English', async () => {
      expect(
        await artistsRepo.findArtistBySlug('leo-tolstoy', 'en'),
      ).toMatchObject({
        name: 'leo-tolstoy',
      });
      expect(
        await paintingsRepo.findPaintingBySlug('anonymous-icon', 'ru'),
      ).toMatchObject({
        name: 'anonymous-icon',
        description: null,
        yearFrom: null,
      });
    });

    it('localizes paintings the same way', async () => {
      expect(
        await paintingsRepo.findPaintingBySlug(
          'girl-with-a-pearl-earring',
          'ru',
        ),
      ).toMatchObject({
        name: 'Девушка с жемчужной серёжкой',
        description: 'A girl in a turban.',
        yearFrom: 1665,
        yearTo: 1665,
        yearCirca: true,
        imageId: data.images.pearlImage.id,
      });
    });

    it('returns undefined for an unknown slug', async () => {
      expect(
        await artistsRepo.findArtistBySlug('nobody', 'en'),
      ).toBeUndefined();
      expect(
        await paintingsRepo.findPaintingBySlug('nothing', 'en'),
      ).toBeUndefined();
    });
  });

  describe('listArtists', () => {
    it('lists newest first and pages by id', async () => {
      const page1 = await artistsRepo.listArtists({ first: 2, locale: 'en' });
      expect(slugs(page1.items)).toEqual(['leo-tolstoy', 'katsushika-hokusai']);
      expect(page1.hasNextPage).toBe(true);

      const page2 = await artistsRepo.listArtists({
        first: 2,
        after: page1.items[1].id,
        locale: 'en',
      });
      expect(slugs(page2.items)).toEqual(['johannes-vermeer']);
      expect(page2.hasNextPage).toBe(false);
    });

    it.each([
      [{ style: 'baroque' }, ['johannes-vermeer']],
      [{ profession: 'painter' }, ['katsushika-hokusai', 'johannes-vermeer']],
      [{ profession: 'writer' }, ['leo-tolstoy']],
      [{ country: 'japan' }, ['katsushika-hokusai']],
      [{ keyword: 'portrait' }, ['johannes-vermeer']],
      [{ language: 'ru' }, ['leo-tolstoy']],
      [{ profession: 'painter', style: 'ukiyo-e' }, ['katsushika-hokusai']],
      [{ style: 'impressionism' }, []],
    ])('filters by %o', async (filter, expected) => {
      const page = await artistsRepo.listArtists({
        first: 10,
        filter,
        locale: 'en',
      });
      expect(slugs(page.items)).toEqual(expected);
    });
  });

  describe('listPaintings', () => {
    it('lists newest first and pages by id', async () => {
      const page = await paintingsRepo.listPaintings({
        first: 3,
        locale: 'en',
      });
      expect(slugs(page.items)).toEqual([
        'anonymous-icon',
        'the-great-wave',
        'the-milkmaid',
      ]);
      expect(page.hasNextPage).toBe(true);
    });

    it.each([
      [
        { artist: 'johannes-vermeer' },
        ['the-milkmaid', 'girl-with-a-pearl-earring'],
      ],
      [{ style: 'ukiyo-e' }, ['the-great-wave']],
      [{ keyword: 'sea' }, ['the-great-wave']],
      // ranges overlap: 1657–1658 touches 1658; undated paintings never match a year filter
      [
        { yearFrom: 1658, yearTo: 1700 },
        ['the-milkmaid', 'girl-with-a-pearl-earring'],
      ],
      [{ yearFrom: 1800 }, ['the-great-wave']],
      [{ yearTo: 1660 }, ['the-milkmaid']],
      [
        { artist: 'johannes-vermeer', keyword: 'portrait' },
        ['girl-with-a-pearl-earring'],
      ],
    ])('filters by %o', async (filter, expected) => {
      const page = await paintingsRepo.listPaintings({
        first: 10,
        filter,
        locale: 'en',
      });
      expect(slugs(page.items)).toEqual(expected);
    });
  });

  describe('styles and art types', () => {
    it('listStyles: all by English name, or only those of one art type', async () => {
      expect(slugs(await lookups.listStyles())).toEqual(['baroque', 'ukiyo-e']);
      expect(slugs(await lookups.listStyles('music'))).toEqual(['baroque']);
      expect(slugs(await lookups.listStyles('graphic-art'))).toEqual([
        'ukiyo-e',
      ]);
      expect(await lookups.listStyles('film')).toEqual([]); // unknown art type
    });

    it('listArtTypes: by English name', async () => {
      expect(slugs(await lookups.listArtTypes())).toEqual([
        'graphic-art',
        'music',
        'painting',
      ]);
    });

    it('artTypesByStyle: keyed by style slug, [] for none', async () => {
      const byStyle = await lookups.artTypesByStyle(['baroque', 'nope']);
      expect(byStyle.get('baroque')).toEqual([
        { slug: 'music', names: { en: 'Music', ru: 'Музыка' } },
        { slug: 'painting', names: { en: 'Painting', ru: 'Живопись' } },
      ]);
      expect(byStyle.get('nope')).toEqual([]);
    });
  });

  describe('batched lookups (one query for many owners)', () => {
    it('termsBy returns each owner’s terms, sorted by English name, and [] for none', async () => {
      const { vermeer, hokusai, tolstoy } = data.artists;
      const types = await lookups.termsBy('artistProfessions', [
        vermeer.id,
        hokusai.id,
        tolstoy.id,
      ]);
      expect(types.get(hokusai.id)).toEqual([
        { slug: 'graphic-artist', names: { en: 'Graphic artist' } },
        { slug: 'painter', names: { en: 'Painter', ru: 'Художник' } },
      ]);
      expect(
        (await lookups.termsBy('artistStyles', [tolstoy.id])).get(tolstoy.id),
      ).toEqual([]);
    });

    it('keywordsBy painting: heaviest in the painting first, then by name', async () => {
      const { wave, pearl, icon } = data.paintings;
      const byPainting = await lookups.keywordsBy('painting', [
        wave.id,
        pearl.id,
        icon.id,
      ]);
      expect(byPainting.get(wave.id)).toEqual([
        { slug: 'waves', names: { en: 'Waves', ru: 'Волны' }, weight: 5 },
        { slug: 'sea', names: { en: 'Sea' }, weight: 2 },
      ]);
      expect(byPainting.get(pearl.id)).toEqual([
        { slug: 'portrait', names: { en: 'Portrait' }, weight: 1 }, // the default
      ]);
      expect(byPainting.get(icon.id)).toEqual([]);
    });

    it('termsBy artistKeywords: plain terms, no weight', async () => {
      const { vermeer } = data.artists;
      const byArtist = await lookups.termsBy('artistKeywords', [vermeer.id]);
      expect(byArtist.get(vermeer.id)).toEqual([
        { slug: 'portrait', names: { en: 'Portrait' } },
      ]);
    });

    it('languagesByArtist', async () => {
      const { tolstoy, vermeer } = data.artists;
      const langs = await artistsRepo.languagesByArtist([
        tolstoy.id,
        vermeer.id,
      ]);
      expect(langs.get(tolstoy.id)).toEqual([
        { code: 'ru', names: { en: 'Russian', ru: 'Русский' } },
      ]);
      expect(langs.get(vermeer.id)).toEqual([]);
    });

    it('paintingsByArtist: earliest first, localized', async () => {
      const { vermeer, tolstoy } = data.artists;
      const byArtist = await paintingsRepo.paintingsByArtist(
        [vermeer.id, tolstoy.id],
        'ru',
      );
      expect(byArtist.get(vermeer.id)?.map((p) => p.name)).toEqual([
        'The Milkmaid',
        'Девушка с жемчужной серёжкой',
      ]);
      expect(byArtist.get(vermeer.id)?.[0]).not.toHaveProperty('artistId');
      expect(byArtist.get(tolstoy.id)).toEqual([]);
    });

    it('artistsByWork painting: credited artists; none for anonymous works', async () => {
      const { wave, icon } = data.paintings;
      const byPainting = await artistsRepo.artistsByWork(
        'painting',
        [wave.id, icon.id],
        'en',
      );
      expect(byPainting.get(wave.id)?.map((a) => a.name)).toEqual([
        'Katsushika Hokusai',
      ]);
      expect(byPainting.get(icon.id)).toEqual([]);
    });

    it('imagesByArtist in display order, imagesById', async () => {
      const { hokusai, vermeer } = data.artists;
      const { hokusaiPortrait, hokusaiSketch, pearlImage } = data.images;
      const byArtist = await artistsRepo.imagesByArtist([
        hokusai.id,
        vermeer.id,
      ]);
      expect(byArtist.get(hokusai.id)?.map((i) => i.id)).toEqual([
        hokusaiPortrait.id,
        hokusaiSketch.id,
      ]);
      expect(byArtist.get(vermeer.id)).toEqual([]);
      const byId = await media.imagesById([pearlImage.id]);
      expect(byId.get(pearlImage.id)?.originalUrl).toBe(
        'https://example.com/pearl.jpg',
      );
    });
  });

  describe('moods', () => {
    it('lists every mood by English name', async () => {
      expect((await lookups.listMoods()).map((m) => m.slug)).toEqual([
        'calm',
        'dramatic',
        'joyful',
      ]);
    });

    it('filters paintings by mood, and links several moods to one painting', async () => {
      const { pearl, wave } = data.paintings;
      const calm = await paintingsRepo.listPaintings({
        first: 10,
        filter: { mood: 'calm' },
        locale: 'en',
      });
      expect(calm.items.map((p) => p.slug).sort()).toEqual(
        [pearl.slug, wave.slug].sort(),
      );
      const joyful = await paintingsRepo.listPaintings({
        first: 10,
        filter: { mood: 'joyful' },
        locale: 'en',
      });
      expect(joyful.items).toEqual([]);

      const byPainting = await lookups.termsBy('paintingMoods', [wave.id]);
      expect(byPainting.get(wave.id)?.map((m) => m.slug)).toEqual([
        'calm',
        'dramatic',
      ]);
    });
  });

  describe('provenance', () => {
    it("reads a painting's facts, localized medium included, and filters by museum", async () => {
      const pearl = await paintingsRepo.findPaintingBySlug(
        'girl-with-a-pearl-earring',
        'ru',
      );
      expect(pearl).toMatchObject({
        medium: 'Холст, масло',
        widthCm: 39,
        heightCm: 44.5,
        inventoryNumber: '670',
        wikidataId: 'Q185372',
        museumId: data.museums.mauritshuis.id,
      });
      const kept = await paintingsRepo.listPaintings({
        first: 10,
        filter: { museum: 'mauritshuis' },
        locale: 'en',
      });
      expect(slugs(kept.items)).toEqual(['girl-with-a-pearl-earring']);
    });

    it('lists museums with their country, and finds them by id', async () => {
      const [museum] = await lookups.listMuseums();
      expect(museum).toMatchObject({
        slug: 'mauritshuis',
        wikidataId: 'Q221092',
        country: { slug: 'dutch-republic' },
      });
      const byId = await lookups.museumsById([data.museums.mauritshuis.id]);
      expect(byId.get(data.museums.mauritshuis.id)?.slug).toBe('mauritshuis');
    });

    it('reads related artists both ways', async () => {
      const { vermeer, hokusai } = data.artists;
      const teachers = await artistsRepo.relatedArtists(
        'teacher',
        true,
        [vermeer.id, hokusai.id],
        'en',
      );
      expect(slugs(teachers.get(vermeer.id)!)).toEqual(['katsushika-hokusai']);
      expect(teachers.get(hokusai.id)).toEqual([]);
      const students = await artistsRepo.relatedArtists(
        'teacher',
        false,
        [hokusai.id],
        'en',
      );
      expect(slugs(students.get(hokusai.id)!)).toEqual(['johannes-vermeer']);
      const influences = await artistsRepo.relatedArtists(
        'influence',
        true,
        [vermeer.id],
        'en',
      );
      expect(influences.get(vermeer.id)).toEqual([]);
    });
  });
});
