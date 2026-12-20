import { inArray } from 'drizzle-orm';
import type { Database } from '../../src/db/db.module.js';
import {
  bookNovels,
  bookPoems,
  books,
  documentUploads,
  keywords,
  novelArtists,
  novelKeywords,
  novels,
  novelMoods,
  novelStyles,
  novelTranslations,
  poemArtists,
  poems,
  poemMoods,
  poemStyles,
  poemTexts,
  poemTranslations,
  styles,
} from '../../src/db/schema/index.js';
import type { seedCatalog } from './catalog.js';

/**
 * Novels and poems on top of seedCatalog, in creation order (ids are time-ordered):
 * - novels: War and Peace (Tolstoy, Russian, 1863–1869, en + ru; keywords sea 1, waves 3),
 *   Anna Karenina (Tolstoy, Russian, 1875–1877, ru only), and an anonymous Dutch novel
 *   (undated, no translation, Baroque);
 * - poems: a wave poem (Hokusai first, then Tolstoy; English, c. 1831, Ukiyo-e, en only) and
 *   a Russian folk poem (undated, ru only, no author).
 */
export async function seedLiterature(
  db: Database,
  catalog: Awaited<ReturnType<typeof seedCatalog>>,
) {
  const { tolstoy, hokusai } = catalog.artists;
  const st = await db
    .select()
    .from(styles)
    .where(inArray(styles.slug, ['baroque', 'ukiyo-e']));
  const baroque = st.find((s) => s.slug === 'baroque')!;
  const ukiyoE = st.find((s) => s.slug === 'ukiyo-e')!;
  const kw = await db
    .select()
    .from(keywords)
    .where(inArray(keywords.slug, ['sea', 'waves']));
  const sea = kw.find((k) => k.slug === 'sea')!;
  const waves = kw.find((k) => k.slug === 'waves')!;

  const insertNovel = async (
    slug: string,
    languageCode: string,
    years: [number, number] | null,
  ) =>
    (
      await db
        .insert(novels)
        .values({
          slug,
          languageCode,
          yearFrom: years?.[0] ?? null,
          yearTo: years?.[1] ?? null,
        })
        .returning()
    )[0];
  const warAndPeace = await insertNovel('war-and-peace', 'ru', [1863, 1869]);
  const anna = await insertNovel('anna-karenina', 'ru', [1875, 1877]);
  const dutch = await insertNovel('dutch-novel', 'nl', null);

  await db.insert(novelTranslations).values([
    { ownerId: warAndPeace.id, locale: 'en', title: 'War and Peace' },
    {
      ownerId: warAndPeace.id,
      locale: 'ru',
      title: 'Война и мир',
      description: 'Роман-эпопея о войне 1812 года.',
    },
    { ownerId: anna.id, locale: 'ru', title: 'Анна Каренина' },
  ]);
  await db.insert(novelArtists).values([
    { workId: warAndPeace.id, artistId: tolstoy.id },
    { workId: anna.id, artistId: tolstoy.id },
  ]);
  await db
    .insert(novelStyles)
    .values([{ ownerId: dutch.id, targetId: baroque.id }]);
  await db
    .insert(novelMoods)
    .values([{ ownerId: anna.id, targetId: catalog.moods.calm.id }]);
  await db.insert(novelKeywords).values([
    { ownerId: warAndPeace.id, targetId: sea.id, weight: 1 },
    { ownerId: warAndPeace.id, targetId: waves.id, weight: 3 },
  ]);

  const [wavePoem] = await db
    .insert(poems)
    .values({
      slug: 'the-wave',
      languageCode: 'en',
      yearFrom: 1831,
      yearTo: 1831,
      yearCirca: true,
    })
    .returning();
  const [folkPoem] = await db
    .insert(poems)
    .values({ slug: 'folk-poem', languageCode: 'ru' })
    .returning();
  await db.insert(poemTranslations).values([
    { ownerId: wavePoem.id, locale: 'en', title: 'The Wave' },
    { ownerId: folkPoem.id, locale: 'ru', title: 'Народный стих' },
  ]);
  await db.insert(poemArtists).values([
    { workId: wavePoem.id, artistId: tolstoy.id, position: 1 },
    { workId: wavePoem.id, artistId: hokusai.id, position: 0 },
  ]);
  await db
    .insert(poemStyles)
    .values([{ ownerId: wavePoem.id, targetId: ukiyoE.id }]);
  // The Wave: its English original and a Russian translation; the folk poem has no text.
  await db.insert(poemTexts).values([
    {
      poemId: wavePoem.id,
      languageCode: 'ru',
      text: 'Волна встаёт,\nволна уходит.',
    },
    {
      poemId: wavePoem.id,
      languageCode: 'en',
      text: 'The wave rises,\nthe wave falls.',
    },
  ]);
  await db.insert(poemMoods).values([
    { ownerId: folkPoem.id, targetId: catalog.moods.calm.id },
    { ownerId: wavePoem.id, targetId: catalog.moods.dramatic.id },
  ]);

  return {
    novels: { warAndPeace, anna, dutch },
    poems: { wavePoem, folkPoem },
  };
}

/**
 * Books on top of seedLiterature, in creation order:
 * - the Russian first edition of War and Peace (1869, no file), the novel on pages 1–1200;
 * - an English collection (2001, ISBN, a ready 950-page pdf): War and Peace (a translation) on 5–900, The Wave (an English original) on 901–902, the Russian folk
 *   poem (a translation) on 903–903;
 * - a Dutch epub (undated) holding the Dutch novel, without pages.
 */
export async function seedBooks(
  db: Database,
  catalog: Awaited<ReturnType<typeof seedCatalog>>,
  literature: Awaited<ReturnType<typeof seedLiterature>>,
) {
  const { warAndPeace, dutch } = literature.novels;
  const { wavePoem, folkPoem } = literature.poems;
  const [pdf, epub] = await db
    .insert(documentUploads)
    .values([
      {
        originalUrl: 'https://example.com/collection.pdf',
        status: 'ready',
        format: 'pdf',
        pageCount: 950,
        sizeBytes: 4_000_000,
        file: 'books/x/book.0000000b.pdf',
      },
      {
        originalUrl: 'https://example.com/dutch.epub',
        status: 'ready',
        format: 'epub',
        sizeBytes: 300_000,
        file: 'books/y/book.0000000c.epub',
      },
    ])
    .returning();
  const [firstEdition] = await db
    .insert(books)
    .values({
      slug: 'voyna-i-mir-1869',
      languageCode: 'ru',
      title: 'Война и мир',
      publisher: 'Типография Т. Рис',
      yearFrom: 1869,
      yearTo: 1869,
    })
    .returning();
  const [collection] = await db
    .insert(books)
    .values({
      slug: 'tolstoy-and-friends',
      languageCode: 'en',
      title: 'Tolstoy and Friends',
      subtitle: 'A novel and two poems',
      isbn: '978-0-00-000000-2',
      yearFrom: 2001,
      yearTo: 2001,
      documentId: pdf.id,
      imageId: catalog.images.pearlImage.id,
    })
    .returning();
  const [dutchEpub] = await db
    .insert(books)
    .values({
      slug: 'dutch-epub',
      languageCode: 'nl',
      title: 'Een roman',
      documentId: epub.id,
    })
    .returning();

  await db.insert(bookNovels).values([
    {
      bookId: firstEdition.id,
      workId: warAndPeace.id,
      pageStart: 1,
      pageEnd: 1200,
    },
    {
      bookId: collection.id,
      workId: warAndPeace.id,
      position: 0,
      pageStart: 5,
      pageEnd: 900,
    },
    { bookId: dutchEpub.id, workId: dutch.id },
  ]);
  await db.insert(bookPoems).values([
    {
      bookId: collection.id,
      workId: folkPoem.id,
      position: 2,
      pageStart: 903,
      pageEnd: 903,
    },
    {
      bookId: collection.id,
      workId: wavePoem.id,
      position: 1,
      pageStart: 901,
      pageEnd: 902,
    },
  ]);

  return {
    books: { firstEdition, collection, dutchEpub },
    documents: { pdf, epub },
  };
}
