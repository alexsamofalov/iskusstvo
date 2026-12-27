// Reference data for the catalog (languages, countries, professions, art types, styles and the
// art types they apply to, music genres, moods, keywords) and an optional demo (two artists with one
// painting each). Idempotent: rows that exist are kept.
// Self-contained like migrate.ts: runs with `node src/db/seed.ts` (`make seed`, `make seed demo=1`).
import pg from 'pg';

type Names = { en: string; ru: string };
type Term = [slug: string, names: Names];

const LANGUAGES: [code: string, names: Names][] = [
  ['en', { en: 'English', ru: 'Английский' }],
  ['ru', { en: 'Russian', ru: 'Русский' }],
  ['nl', { en: 'Dutch', ru: 'Нидерландский' }],
  ['ja', { en: 'Japanese', ru: 'Японский' }],
  ['fr', { en: 'French', ru: 'Французский' }],
  ['de', { en: 'German', ru: 'Немецкий' }],
  ['it', { en: 'Italian', ru: 'Итальянский' }],
  ['es', { en: 'Spanish', ru: 'Испанский' }],
];

const COUNTRIES: [slug: string, iso: string | null, names: Names][] = [
  ['russia', 'RU', { en: 'Russia', ru: 'Россия' }],
  ['netherlands', 'NL', { en: 'Netherlands', ru: 'Нидерланды' }],
  [
    'dutch-republic',
    null,
    { en: 'Dutch Republic', ru: 'Республика Соединённых провинций' },
  ],
  ['japan', 'JP', { en: 'Japan', ru: 'Япония' }],
  ['france', 'FR', { en: 'France', ru: 'Франция' }],
  ['italy', 'IT', { en: 'Italy', ru: 'Италия' }],
  ['germany', 'DE', { en: 'Germany', ru: 'Германия' }],
  ['spain', 'ES', { en: 'Spain', ru: 'Испания' }],
];

const PROFESSIONS: Term[] = [
  ['painter', { en: 'Painter', ru: 'Художник' }],
  ['graphic-artist', { en: 'Graphic artist', ru: 'График' }],
  ['writer', { en: 'Writer', ru: 'Писатель' }],
  ['poet', { en: 'Poet', ru: 'Поэт' }],
  ['sculptor', { en: 'Sculptor', ru: 'Скульптор' }],
  ['architect', { en: 'Architect', ru: 'Архитектор' }],
  ['photographer', { en: 'Photographer', ru: 'Фотограф' }],
  ['composer', { en: 'Composer', ru: 'Композитор' }],
  ['musician', { en: 'Musician', ru: 'Музыкант' }],
  ['singer', { en: 'Singer', ru: 'Певец' }],
  ['conductor', { en: 'Conductor', ru: 'Дирижёр' }],
];

const MUSIC_GENRES: Term[] = [
  ['classical', { en: 'Classical', ru: 'Классическая музыка' }],
  ['symphony', { en: 'Symphony', ru: 'Симфония' }],
  ['opera', { en: 'Opera', ru: 'Опера' }],
  ['chamber', { en: 'Chamber music', ru: 'Камерная музыка' }],
  ['romance', { en: 'Romance (art song)', ru: 'Романс' }],
  ['folk', { en: 'Folk', ru: 'Народная музыка' }],
  ['jazz', { en: 'Jazz', ru: 'Джаз' }],
  ['rock', { en: 'Rock', ru: 'Рок' }],
  ['pop', { en: 'Pop', ru: 'Поп' }],
  ['electronic', { en: 'Electronic', ru: 'Электронная музыка' }],
  ['film-score', { en: 'Film score', ru: 'Музыка к фильму' }],
];

/** Moods any work can convey; a work links several (painting_moods, music_track_moods…). */
const MOODS: Term[] = [
  ['calm', { en: 'Calm', ru: 'Спокойствие' }],
  ['joyful', { en: 'Joyful', ru: 'Радость' }],
  ['melancholic', { en: 'Melancholic', ru: 'Меланхолия' }],
  ['dramatic', { en: 'Dramatic', ru: 'Драматизм' }],
  ['romantic', { en: 'Romantic', ru: 'Романтика' }],
  ['mysterious', { en: 'Mysterious', ru: 'Загадочность' }],
  ['tense', { en: 'Tense', ru: 'Тревога' }],
  ['nostalgic', { en: 'Nostalgic', ru: 'Ностальгия' }],
  ['solemn', { en: 'Solemn', ru: 'Торжественность' }],
  ['playful', { en: 'Playful', ru: 'Игривость' }],
  ['dark', { en: 'Dark', ru: 'Мрачность' }],
  ['hopeful', { en: 'Hopeful', ru: 'Надежда' }],
];

/** Kinds of art; styles say which of them they apply to (STYLE_ART_TYPES). */
const ART_TYPES: Term[] = [
  ['painting', { en: 'Painting', ru: 'Живопись' }],
  ['graphic-art', { en: 'Graphic art', ru: 'Графика' }],
  ['sculpture', { en: 'Sculpture', ru: 'Скульптура' }],
  ['architecture', { en: 'Architecture', ru: 'Архитектура' }],
  ['photography', { en: 'Photography', ru: 'Фотография' }],
  ['music', { en: 'Music', ru: 'Музыка' }],
  ['novel', { en: 'Novel', ru: 'Роман' }],
  ['poem', { en: 'Poem', ru: 'Стихотворение' }],
  ['film', { en: 'Film', ru: 'Кино' }],
];

const STYLES: Term[] = [
  ['renaissance', { en: 'Renaissance', ru: 'Возрождение' }],
  ['baroque', { en: 'Baroque', ru: 'Барокко' }],
  [
    'dutch-golden-age',
    { en: 'Dutch Golden Age', ru: 'Золотой век голландской живописи' },
  ],
  ['ukiyo-e', { en: 'Ukiyo-e', ru: 'Укиё-э' }],
  ['romanticism', { en: 'Romanticism', ru: 'Романтизм' }],
  ['realism', { en: 'Realism', ru: 'Реализм' }],
  ['impressionism', { en: 'Impressionism', ru: 'Импрессионизм' }],
  ['avant-garde', { en: 'Avant-garde', ru: 'Авангард' }],
];

/** Which kinds of art each style applies to. Links are only added: removing one is manual. */
const STYLE_ART_TYPES: Record<string, string[]> = {
  renaissance: ['painting', 'sculpture', 'architecture', 'music', 'poem'],
  baroque: ['painting', 'sculpture', 'architecture', 'music', 'poem'],
  'dutch-golden-age': ['painting'],
  'ukiyo-e': ['painting', 'graphic-art'],
  romanticism: ['painting', 'music', 'novel', 'poem'],
  realism: ['painting', 'novel', 'film'],
  impressionism: ['painting', 'music'],
  'avant-garde': [
    'painting',
    'sculpture',
    'architecture',
    'music',
    'poem',
    'film',
  ],
};

const KEYWORDS: Term[] = [
  ['portrait', { en: 'Portrait', ru: 'Портрет' }],
  ['landscape', { en: 'Landscape', ru: 'Пейзаж' }],
  ['village', { en: 'Village', ru: 'Деревня' }],
  ['genre-scene', { en: 'Genre scene', ru: 'Жанровая сцена' }],
  ['sea', { en: 'Sea', ru: 'Море' }],
  ['woodblock-print', { en: 'Woodblock print', ru: 'Ксилография' }],
  ['christmas', { en: 'Christmas', ru: 'Рождество' }],
  ['mount-fuji', { en: 'Mount Fuji', ru: 'Гора Фудзи' }],
];

async function seedReference(db: pg.ClientBase): Promise<void> {
  for (const [code, names] of LANGUAGES) {
    await db.query(
      'INSERT INTO languages (code, names, is_locale) VALUES ($1, $2, true) ON CONFLICT (code) DO UPDATE SET is_locale = true',
      [code, names],
    );
  }
  for (const [slug, iso, names] of COUNTRIES) {
    await db.query(
      'INSERT INTO countries (slug, iso_code, names) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [slug, iso, names],
    );
  }
  for (const [table, rows] of [
    ['keywords', KEYWORDS],
    ['professions', PROFESSIONS],
    ['art_types', ART_TYPES],
    ['music_genres', MUSIC_GENRES],
    ['styles', STYLES],
    ['moods', MOODS],
  ] as const) {
    for (const [slug, names] of rows) {
      await db.query(
        `INSERT INTO ${table} (slug, names) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [slug, names],
      );
    }
  }
  for (const [style, artTypes] of Object.entries(STYLE_ART_TYPES)) {
    await db.query(
      `INSERT INTO style_art_types (style_id, art_type_id)
       SELECT s.id, t.id FROM styles s, art_types t
       WHERE s.slug = $1 AND t.slug = ANY($2) ON CONFLICT DO NOTHING`,
      [style, artTypes],
    );
  }
}

interface DemoArtist {
  slug: string;
  born: number;
  died: number;
  translations: Record<'en' | 'ru', { name: string; biography: string }>;
  styles: string[];
  countries: string[];
  professions: string[];
  keywords: string[];
  painting: {
    slug: string;
    years: [number, number];
    circa: boolean;
    /** Linked when an image with this source URL was imported. */
    imageUrl: string;
    translations: Record<'en' | 'ru', { name: string; description: string }>;
    styles: string[];
    moods: string[];
    /** Weight 1–10: how much the keyword tells about this painting. */
    keywords: [slug: string, weight: number][];
  };
}

const DEMO: DemoArtist[] = [
  {
    slug: 'johannes-vermeer',
    born: 1632,
    died: 1675,
    translations: {
      en: {
        name: 'Johannes Vermeer',
        biography:
          'Dutch Golden Age painter of quiet domestic interiors, from Delft.',
      },
      ru: {
        name: 'Ян Вермеер',
        biography:
          'Делфтский художник Золотого века, мастер тихих бытовых интерьеров.',
      },
    },
    styles: ['baroque', 'dutch-golden-age'],
    countries: ['dutch-republic'],
    professions: ['painter'],
    keywords: ['genre-scene'],
    painting: {
      slug: 'girl-with-a-pearl-earring',
      years: [1665, 1665],
      circa: true,
      imageUrl:
        'https://upload.wikimedia.org/wikipedia/commons/0/0f/1665_Girl_with_a_Pearl_Earring.jpg',
      translations: {
        en: {
          name: 'Girl with a Pearl Earring',
          description:
            'A tronie of a girl in a turban, turning towards the viewer.',
        },
        ru: {
          name: 'Девушка с жемчужной серёжкой',
          description: 'Трони девушки в тюрбане, обернувшейся к зрителю.',
        },
      },
      styles: ['dutch-golden-age'],
      moods: ['calm', 'mysterious'],
      keywords: [['portrait', 3]],
    },
  },
  {
    slug: 'katsushika-hokusai',
    born: 1760,
    died: 1849,
    translations: {
      en: {
        name: 'Katsushika Hokusai',
        biography: 'Japanese ukiyo-e painter and printmaker of the Edo period.',
      },
      ru: {
        name: 'Кацусика Хокусай',
        biography: 'Японский художник и гравёр укиё-э периода Эдо.',
      },
    },
    styles: ['ukiyo-e'],
    countries: ['japan'],
    professions: ['painter', 'graphic-artist'],
    keywords: ['woodblock-print'],
    painting: {
      slug: 'the-great-wave-off-kanagawa',
      years: [1830, 1832],
      circa: false,
      imageUrl:
        'https://upload.wikimedia.org/wikipedia/commons/a/a5/Tsunami_by_hokusai_19th_century.jpg',
      translations: {
        en: {
          name: 'The Great Wave off Kanagawa',
          description:
            'A towering wave threatens three boats, with Mount Fuji behind.',
        },
        ru: {
          name: 'Большая волна в Канагаве',
          description:
            'Огромная волна нависает над тремя лодками, вдали гора Фудзи.',
        },
      },
      styles: ['ukiyo-e'],
      moods: ['dramatic', 'tense'],
      keywords: [
        ['sea', 2],
        ['landscape', 1],
        ['woodblock-print', 2],
        ['mount-fuji', 3],
      ],
    },
  },
];

async function link(
  db: pg.ClientBase,
  table: string,
  ownerColumn: string,
  ownerId: string,
  targetColumn: string,
  lookup: string,
  slugs: string[],
): Promise<void> {
  await db.query(
    `INSERT INTO ${table} (${ownerColumn}, ${targetColumn})
     SELECT $1, id FROM ${lookup} WHERE slug = ANY($2) ON CONFLICT DO NOTHING`,
    [ownerId, slugs],
  );
}

async function upsertId(
  db: pg.ClientBase,
  insert: string,
  select: string,
  params: unknown[],
) {
  const inserted = await db.query<{ id: string }>(insert, params);
  if (inserted.rows[0]) return inserted.rows[0].id;
  const existing = await db.query<{ id: string }>(select, [params[0]]);
  return existing.rows[0].id;
}

async function seedDemo(db: pg.ClientBase): Promise<void> {
  for (const a of DEMO) {
    const artistId = await upsertId(
      db,
      `INSERT INTO artists (slug, birth_year, death_year) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING RETURNING id`,
      'SELECT id FROM artists WHERE slug = $1',
      [a.slug, a.born, a.died],
    );
    for (const [locale, t] of Object.entries(a.translations)) {
      await db.query(
        `INSERT INTO artist_translations (artist_id, locale, name, biography)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [artistId, locale, t.name, t.biography],
      );
    }
    await link(
      db,
      'artist_styles',
      'artist_id',
      artistId,
      'style_id',
      'styles',
      a.styles,
    );
    await link(
      db,
      'artist_countries',
      'artist_id',
      artistId,
      'country_id',
      'countries',
      a.countries,
    );
    await link(
      db,
      'artist_professions',
      'artist_id',
      artistId,
      'profession_id',
      'professions',
      a.professions,
    );
    await link(
      db,
      'artist_keywords',
      'artist_id',
      artistId,
      'keyword_id',
      'keywords',
      a.keywords,
    );

    const p = a.painting;
    const image = await db.query<{ id: string }>(
      `SELECT id FROM image_uploads WHERE original_url = $1 AND status = 'ready'`,
      [p.imageUrl],
    );
    const paintingId = await upsertId(
      db,
      `INSERT INTO paintings (slug, year_from, year_to, year_circa, image_id)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING id`,
      'SELECT id FROM paintings WHERE slug = $1',
      [p.slug, p.years[0], p.years[1], p.circa, image.rows[0]?.id ?? null],
    );
    for (const [locale, t] of Object.entries(p.translations)) {
      await db.query(
        `INSERT INTO painting_translations (painting_id, locale, name, description)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [paintingId, locale, t.name, t.description],
      );
    }
    await db.query(
      'INSERT INTO painting_artists (painting_id, artist_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [paintingId, artistId],
    );
    await link(
      db,
      'painting_styles',
      'painting_id',
      paintingId,
      'style_id',
      'styles',
      p.styles,
    );
    await link(
      db,
      'painting_moods',
      'painting_id',
      paintingId,
      'mood_id',
      'moods',
      p.moods,
    );
    // A link that exists keeps its weight: someone may have tuned it.
    for (const [slug, weight] of p.keywords) {
      await db.query(
        `INSERT INTO painting_keywords (painting_id, keyword_id, weight)
         SELECT $1, id, $3 FROM keywords WHERE slug = $2 ON CONFLICT DO NOTHING`,
        [paintingId, slug, weight],
      );
    }
    console.log(
      `  ${a.slug} / ${p.slug}${image.rows[0] ? ' (with image)' : ' (no image imported yet)'}`,
    );
  }
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query('BEGIN');
  await seedReference(client);
  console.log('✓ reference data');
  if (process.argv.includes('--demo')) {
    await seedDemo(client);
    console.log('✓ demo artists and paintings');
  }
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  console.error('✗ seed failed:', error);
  process.exitCode = 1;
} finally {
  await client.end();
}
