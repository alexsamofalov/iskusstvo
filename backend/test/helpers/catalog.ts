import { eq } from 'drizzle-orm';
import type { Database } from '../../src/db/db.module.js';
import {
  artTypes,
  artistProfessions,
  artistRelations,
  artistSources,
  museums,
  paintingSources,
  artistCountries,
  artistImages,
  artistKeywords,
  artistLanguages,
  artists,
  artistStyles,
  artistTranslations,
  professions,
  countries,
  imageUploads,
  keywords,
  languages,
  moods,
  paintingArtists,
  paintingKeywords,
  paintingMoods,
  paintings,
  paintingStyles,
  paintingTranslations,
  styleArtTypes,
  styles,
} from '../../src/db/schema/index.js';

/**
 * A small catalog for tests, inserted in creation order (ids are time-ordered):
 * - Vermeer (en + ru, Baroque, Dutch Republic, painter, portrait) with Girl with a Pearl
 *   Earring (c. 1665, ready image) and The Milkmaid (1657–1658);
 * - Hokusai (en only, Ukiyo-e, Japan, painter + graphic artist) with The Great Wave
 *   (1830–1832; keywords sea, weight 2, and waves, weight 5, in it), and a portrait image;
 * - Tolstoy (ru only, writer, writes in Russian), no paintings;
 * - an anonymous, undated icon with no artist and no translation;
 * - art types painting, graphic art and music: Baroque applies to painting and music, Ukiyo-e
 *   to painting and graphic art;
 * - provenance: the Mauritshuis (Dutch Republic) keeps the Pearl, which has its medium, size,
 *   inventory number, Wikidata id and two sources; Vermeer has a Wikidata source and Hokusai
 *   as a (made-up) teacher; the Pearl's image is public domain.
 */
export async function seedCatalog(db: Database) {
  await db.insert(languages).values([
    { code: 'ru', names: { en: 'Russian', ru: 'Русский' }, isLocale: true },
    { code: 'nl', names: { en: 'Dutch' }, isLocale: true },
  ]);
  const [baroque, ukiyoE] = await db
    .insert(styles)
    .values([
      { slug: 'baroque', names: { en: 'Baroque', ru: 'Барокко' } },
      { slug: 'ukiyo-e', names: { en: 'Ukiyo-e', ru: 'Укиё-э' } },
    ])
    .returning();
  const [calm, dramatic] = await db
    .insert(moods)
    .values([
      { slug: 'calm', names: { en: 'Calm', ru: 'Спокойствие' } },
      { slug: 'dramatic', names: { en: 'Dramatic' } },
      { slug: 'joyful', names: { en: 'Joyful' } }, // linked to nothing
    ])
    .returning();
  const [painting, graphicArt, music] = await db
    .insert(artTypes)
    .values([
      { slug: 'painting', names: { en: 'Painting', ru: 'Живопись' } },
      { slug: 'graphic-art', names: { en: 'Graphic art' } },
      { slug: 'music', names: { en: 'Music', ru: 'Музыка' } },
    ])
    .returning();
  await db.insert(styleArtTypes).values([
    { ownerId: baroque.id, targetId: painting.id },
    { ownerId: baroque.id, targetId: music.id },
    { ownerId: ukiyoE.id, targetId: painting.id },
    { ownerId: ukiyoE.id, targetId: graphicArt.id },
  ]);
  const [dutchRepublic, japan, russia] = await db
    .insert(countries)
    .values([
      { slug: 'dutch-republic', names: { en: 'Dutch Republic' } },
      { slug: 'japan', isoCode: 'JP', names: { en: 'Japan', ru: 'Япония' } },
      { slug: 'russia', isoCode: 'RU', names: { en: 'Russia' } },
    ])
    .returning();
  const [painter, graphic, writer] = await db
    .insert(professions)
    .values([
      { slug: 'painter', names: { en: 'Painter', ru: 'Художник' } },
      { slug: 'graphic-artist', names: { en: 'Graphic artist' } },
      { slug: 'writer', names: { en: 'Writer' } },
    ])
    .returning();
  const [portrait, sea, wavesKeyword] = await db
    .insert(keywords)
    .values([
      { slug: 'portrait', names: { en: 'Portrait' } },
      { slug: 'sea', names: { en: 'Sea' } },
      { slug: 'waves', names: { en: 'Waves', ru: 'Волны' } },
    ])
    .returning();

  const insertArtist = async (slug: string, born: number, died: number) =>
    (
      await db
        .insert(artists)
        .values({ slug, birthYear: born, deathYear: died })
        .returning()
    )[0];
  const vermeer = await insertArtist('johannes-vermeer', 1632, 1675);
  const hokusai = await insertArtist('katsushika-hokusai', 1760, 1849);
  const tolstoy = await insertArtist('leo-tolstoy', 1828, 1910);
  await db.insert(artistTranslations).values([
    {
      ownerId: vermeer.id,
      locale: 'en',
      name: 'Johannes Vermeer',
      biography: 'Painter from Delft.',
    },
    { ownerId: vermeer.id, locale: 'ru', name: 'Ян Вермеер', biography: null },
    { ownerId: hokusai.id, locale: 'en', name: 'Katsushika Hokusai' },
    { ownerId: tolstoy.id, locale: 'ru', name: 'Лев Толстой' },
  ]);
  await db.insert(artistStyles).values([
    { ownerId: vermeer.id, targetId: baroque.id },
    { ownerId: hokusai.id, targetId: ukiyoE.id },
  ]);
  await db.insert(artistCountries).values([
    { ownerId: vermeer.id, targetId: dutchRepublic.id },
    { ownerId: hokusai.id, targetId: japan.id },
    { ownerId: tolstoy.id, targetId: russia.id },
  ]);
  await db.insert(artistProfessions).values([
    { ownerId: vermeer.id, targetId: painter.id },
    { ownerId: hokusai.id, targetId: painter.id },
    { ownerId: hokusai.id, targetId: graphic.id },
    { ownerId: tolstoy.id, targetId: writer.id },
  ]);
  await db
    .insert(artistKeywords)
    .values([{ ownerId: vermeer.id, targetId: portrait.id }]);
  await db
    .insert(artistLanguages)
    .values([{ artistId: tolstoy.id, languageCode: 'ru' }]);

  const [pearlImage, hokusaiPortrait, hokusaiSketch] = await db
    .insert(imageUploads)
    .values([
      {
        originalUrl: 'https://example.com/pearl.jpg',
        status: 'ready',
        width: 800,
        height: 937,
        ratio: 800 / 937,
        image: 'images/pearl/image.00000001.avif',
        license: 'pd',
        credit: 'Mauritshuis',
        sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:Pearl.jpg',
      },
      { originalUrl: 'https://example.com/hokusai.jpg' },
      { originalUrl: 'https://example.com/hokusai-sketch.jpg' },
    ])
    .returning();
  await db.insert(artistImages).values([
    { artistId: hokusai.id, imageId: hokusaiSketch.id, position: 1 },
    { artistId: hokusai.id, imageId: hokusaiPortrait.id, position: 0 },
  ]);

  const [mauritshuis] = await db
    .insert(museums)
    .values({
      slug: 'mauritshuis',
      names: { en: 'Mauritshuis', ru: 'Маурицхёйс' },
      countryId: dutchRepublic.id,
      wikidataId: 'Q221092',
    })
    .returning();

  const insertPainting = async (
    slug: string,
    years: [number, number] | null,
    imageId: string | null = null,
  ) =>
    (
      await db
        .insert(paintings)
        .values({
          slug,
          yearFrom: years?.[0] ?? null,
          yearTo: years?.[1] ?? null,
          yearCirca: slug === 'girl-with-a-pearl-earring',
          imageId,
        })
        .returning()
    )[0];
  const pearl = await insertPainting(
    'girl-with-a-pearl-earring',
    [1665, 1665],
    pearlImage.id,
  );
  await db
    .update(paintings)
    .set({
      widthCm: 39,
      heightCm: 44.5,
      museumId: mauritshuis.id,
      inventoryNumber: '670',
      wikidataId: 'Q185372',
    })
    .where(eq(paintings.id, pearl.id));
  const milkmaid = await insertPainting('the-milkmaid', [1657, 1658]);
  const wave = await insertPainting('the-great-wave', [1830, 1832]);
  const icon = await insertPainting('anonymous-icon', null);
  await db.insert(paintingTranslations).values([
    {
      ownerId: pearl.id,
      locale: 'en',
      name: 'Girl with a Pearl Earring',
      description: 'A girl in a turban.',
      medium: 'Oil on canvas',
    },
    {
      ownerId: pearl.id,
      locale: 'ru',
      name: 'Девушка с жемчужной серёжкой',
      medium: 'Холст, масло',
    },
    { ownerId: milkmaid.id, locale: 'en', name: 'The Milkmaid' },
    {
      ownerId: wave.id,
      locale: 'en',
      name: 'The Great Wave off Kanagawa',
    },
  ]);
  await db.insert(paintingArtists).values([
    { workId: pearl.id, artistId: vermeer.id },
    { workId: milkmaid.id, artistId: vermeer.id },
    { workId: wave.id, artistId: hokusai.id },
  ]);
  await db.insert(paintingStyles).values([
    { ownerId: pearl.id, targetId: baroque.id },
    { ownerId: milkmaid.id, targetId: baroque.id },
    { ownerId: wave.id, targetId: ukiyoE.id },
  ]);
  await db.insert(paintingMoods).values([
    { ownerId: pearl.id, targetId: calm.id },
    { ownerId: wave.id, targetId: dramatic.id },
    { ownerId: wave.id, targetId: calm.id },
  ]);
  await db.insert(paintingKeywords).values([
    { ownerId: pearl.id, targetId: portrait.id },
    { ownerId: wave.id, targetId: sea.id, weight: 2 },
    // Heavier than "sea" but sorts after it by name: checks weight-first order.
    { ownerId: wave.id, targetId: wavesKeyword.id, weight: 5 },
  ]);

  await db.insert(paintingSources).values([
    {
      ownerId: pearl.id,
      source: 'wikidata',
      externalId: 'Q185372',
      url: 'https://www.wikidata.org/wiki/Q185372',
    },
    { ownerId: pearl.id, source: 'mauritshuis', externalId: '670' },
  ]);
  await db
    .update(artists)
    .set({ wikidataId: 'Q41264' })
    .where(eq(artists.id, vermeer.id));
  await db.insert(artistSources).values({
    ownerId: vermeer.id,
    source: 'wikidata',
    externalId: 'Q41264',
    url: 'https://www.wikidata.org/wiki/Q41264',
  });
  await db.insert(artistRelations).values({
    artistId: vermeer.id,
    relatedArtistId: hokusai.id,
    kind: 'teacher',
  });

  return {
    artists: { vermeer, hokusai, tolstoy },
    paintings: { pearl, milkmaid, wave, icon },
    images: { pearlImage, hokusaiPortrait, hokusaiSketch },
    moods: { calm, dramatic },
    museums: { mauritshuis },
  };
}
