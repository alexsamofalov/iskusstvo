import { inArray } from 'drizzle-orm';
import type { Database } from '../../src/db/db.module.js';
import {
  keywords,
  novelArtists,
  novelKeywords,
  novels,
  novelStyles,
  novelTranslations,
  poemArtists,
  poems,
  poemStyles,
  poemTranslations,
  styles,
} from '../../src/db/schema.js';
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
    { workId: warAndPeace.id, locale: 'en', title: 'War and Peace' },
    {
      workId: warAndPeace.id,
      locale: 'ru',
      title: 'Война и мир',
      description: 'Роман-эпопея о войне 1812 года.',
    },
    { workId: anna.id, locale: 'ru', title: 'Анна Каренина' },
  ]);
  await db.insert(novelArtists).values([
    { workId: warAndPeace.id, artistId: tolstoy.id },
    { workId: anna.id, artistId: tolstoy.id },
  ]);
  await db
    .insert(novelStyles)
    .values([{ ownerId: dutch.id, targetId: baroque.id }]);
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
    { workId: wavePoem.id, locale: 'en', title: 'The Wave' },
    { workId: folkPoem.id, locale: 'ru', title: 'Народный стих' },
  ]);
  await db.insert(poemArtists).values([
    { workId: wavePoem.id, artistId: tolstoy.id, position: 1 },
    { workId: wavePoem.id, artistId: hokusai.id, position: 0 },
  ]);
  await db
    .insert(poemStyles)
    .values([{ ownerId: wavePoem.id, targetId: ukiyoE.id }]);

  return {
    novels: { warAndPeace, anna, dutch },
    poems: { wavePoem, folkPoem },
  };
}
