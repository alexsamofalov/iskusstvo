import type { WriterRef } from '../literature-source.js';
import { titleKey, WriterWorks, type WikidataWork } from '../writer-works.js';
import {
  buildGutenbergIndex,
  foldName,
  kindOfBook,
  parsePerson,
  type GutenbergBook,
} from './gutenberg-index.js';
import {
  booksBy,
  GutenbergSource,
  gutenbergEpubUrl,
  isWriter,
  mainLanguage,
  matchEditions,
} from './gutenberg.source.js';
import type { SourceHttp } from '../../source-http.js';

const tolstoy: WriterRef = {
  artistId: 'a1',
  slug: 'leo-tolstoy',
  wikidataId: 'Q7243',
  names: { en: 'Leo Tolstoy', ru: 'Лев Толстой' },
  birthYear: 1828,
  deathYear: 1910,
  sourceIds: {},
  languages: [
    { code: 'fr', name: 'French' },
    { code: 'ru', name: 'Russian' },
  ],
};

const person = (name: string, birth: number | null, death: number | null) => ({
  name,
  birth,
  death,
});

const book = (
  id: number,
  title: string,
  extra: Partial<GutenbergBook> = {},
): GutenbergBook => ({
  id,
  title,
  authors: [person('Tolstoy, Leo, graf', 1828, 1910)],
  translators: [],
  subjects: '',
  categories: ['Novels'],
  ...extra,
});

const maude = [
  person('Maude, Aylmer', 1858, 1938),
  person('Maude, Louise', 1855, 1939),
];

const work = (qid: string, title: string, extra: Partial<WikidataWork> = {}) =>
  ({
    qid,
    kind: 'novel',
    title,
    names: [titleKey(title)],
    language: { code: 'ru', name: 'Russian' },
    sitelinks: 50,
    gutenbergIds: [],
    ...extra,
  }) satisfies WikidataWork;

describe('Gutenberg catalog', () => {
  it('reads a person with their years and role, BCE included', () => {
    expect(parsePerson('Garnett, Constance, 1861-1946 [Translator]')).toEqual({
      person: person('Garnett, Constance', 1861, 1946),
      role: 'Translator',
    });
    expect(parsePerson('Virgil, 71 BCE-20 BCE')).toEqual({
      person: person('Virgil', -71, -20),
    });
    expect(parsePerson('Seltzer, Thomas, 1875?-1943 [Editor]')?.person).toEqual(
      person('Seltzer, Thomas', 1875, 1943),
    );
    expect(parsePerson('Milne-Home, Mary Pamela [Translator]')?.person).toEqual(
      person('Milne-Home, Mary Pamela', null, null),
    );
  });

  it('tells novels and poems from stories and plays', () => {
    expect(kindOfBook(book(1, 'x'))).toBe('novel');
    expect(kindOfBook(book(1, 'x', { categories: ['Poetry'] }))).toBe('poem');
    expect(
      kindOfBook(
        book(1, 'x', { categories: [], subjects: 'Epic poetry, Latin' }),
      ),
    ).toBe('poem');
    expect(
      kindOfBook(book(1, 'x', { categories: ['Short Stories'] })),
    ).toBeUndefined();
    expect(
      kindOfBook(
        book(1, 'x', { categories: ['Poetry', 'Plays/Films/Dramas'] }),
      ),
    ).toBeUndefined();
  });

  it('indexes English texts by the surnames of their authors proper', async () => {
    const csv = [
      'Text#,Type,Issued,Title,Language,Authors,Subjects,LoCC,Bookshelves',
      '2600,Text,2001-04-01,War and Peace,en,"Tolstoy, Leo, graf, 1828-1910; Maude, Aylmer, 1858-1938 [Translator]",Historical fiction,PG,"Best Books Ever Listings; Category: Novels"',
      '2601,Text,2001-04-01,Voyna i mir,ru,"Tolstoy, Leo, graf, 1828-1910",,PG,',
      '2602,Sound,2001-04-01,War and Peace,en,"Tolstoy, Leo, graf, 1828-1910",,PG,',
      '5741,Text,2001-04-01,Stories,en,"Gogol, Nikolai, 1809-1852 [Contributor]",,PG,',
    ].join('\n');
    const http = {
      chunks: async function* () {
        yield csv;
      },
    } as unknown as SourceHttp;
    const index = await buildGutenbergIndex(http, new Date('2026-12-22'));
    expect(Object.keys(index.books)).toEqual(['2600']);
    expect(index.bySurname).toEqual({ tolstoy: [2600] });
    expect(index.books[2600]).toMatchObject({
      translators: [person('Maude, Aylmer', 1858, 1938)],
      categories: ['Novels'],
    });
  });

  it('folds names and titles', () => {
    expect(foldName('Dostoyévsky, Fyodor')).toBe('dostoyevsky fyodor');
    expect(titleKey('The Cossacks: A Tale of 1852')).toBe('cossacks');
    expect(titleKey('Les Misérables, v. 1/5: Fantine')).toBe('les miserables');
    expect(titleKey('The Works of Edgar Allan Poe — Volume 3')).toBe(
      'works of edgar allan poe',
    );
  });
});

describe('Gutenberg source', () => {
  it('knows the writer by a shared name and the same years, give or take two', () => {
    expect(isWriter(person('Tolstoy, Leo, graf', 1828, 1910), tolstoy)).toBe(
      true,
    );
    expect(
      isWriter(person('Tolstoy, Alexey Nikolayevich', 1883, 1945), tolstoy),
    ).toBe(false);
    expect(isWriter(person('Tolstoy, Leo', null, null), tolstoy)).toBe(false);
  });

  it('finds the books of a writer whose catalog name differs from theirs', () => {
    const cervantes: WriterRef = {
      ...tolstoy,
      names: { en: 'Miguel de Cervantes' },
      birthYear: 1547,
      deathYear: 1616,
    };
    const quixote = book(996, 'Don Quixote', {
      authors: [person('Cervantes Saavedra, Miguel de', 1547, 1616)],
    });
    const index = {
      builtAt: '',
      books: { 996: quixote },
      bySurname: { 'cervantes saavedra': [996] },
    };
    expect(booksBy(index, cervantes)).toEqual([quixote]);
  });

  it('takes translations whose translators died by 1955, best-known works first', () => {
    const editions = matchEditions(
      [
        book(985, 'Father Sergius', { translators: maude }),
        book(1399, 'Anna Karenina', {
          translators: [person('Garnett, Constance', 1861, 1946)],
        }),
        book(2600, 'War and Peace', { translators: maude }),
        book(4344, 'Hadji Murad', {
          translators: [person('Someone', null, null)],
        }),
        book(17352, 'The Awakening', {
          translators: [person('Smith, William E.', 1900, 1970)],
        }),
      ],
      [
        work('Q161531', 'War and Peace', { sitelinks: 100 }),
        work('Q147787', 'Anna Karenina', { sitelinks: 90 }),
      ],
      tolstoy,
    );
    expect(editions.map((e) => e.record.externalId)).toEqual([
      '2600',
      '1399',
      '985',
    ]);
    expect(editions[0]).toMatchObject({
      work: {
        record: { source: 'wikidata', externalId: 'Q161531' },
        kind: 'novel',
        language: { code: 'ru' },
      },
      languageCode: 'en',
      title: 'War and Peace',
      document: {
        url: gutenbergEpubUrl(2600),
        license: 'pd',
        credit: 'Project Gutenberg',
        pageUrl: 'https://www.gutenberg.org/ebooks/2600',
      },
    });
    // A work with no Wikidata item: the language most of the writer's works are in.
    expect(editions[2]!.work).toMatchObject({
      record: { source: 'gutenberg', externalId: '985' },
      language: { code: 'ru' },
    });
  });

  it('needs a named translator for a writer of another language, even unmarked', () => {
    expect(matchEditions([book(1, 'Childhood')], [], tolstoy)).toEqual([]);
  });

  it('keeps the complete edition of a work over its volumes', () => {
    const hugo: WriterRef = {
      ...tolstoy,
      names: { en: 'Victor Hugo' },
      languages: [{ code: 'fr', name: 'French' }],
    };
    const hapgood = [person('Hapgood, Isabel Florence', 1850, 1928)];
    const editions = matchEditions(
      [
        book(48731, 'Les Misérables, v. 1/5: Fantine', {
          translators: hapgood,
        }),
        book(135, 'Les Misérables', { translators: hapgood }),
      ],
      [
        work('Q180736', 'Les Misérables', {
          language: { code: 'fr', name: 'French' },
        }),
      ],
      hugo,
    );
    expect(editions.map((e) => e.record.externalId)).toEqual(['135']);
  });

  it('takes one edition of a work per translator', () => {
    const dickens: WriterRef = {
      ...tolstoy,
      names: { en: 'Charles Dickens' },
      languages: [{ code: 'en', name: 'English' }],
    };
    const editions = matchEditions(
      [
        book(730, 'Oliver Twist'),
        book(46675, "Oliver Twist; or, The Parish Boy's Progress. Illustrated"),
      ],
      [work('Q164974', 'Oliver Twist', { language: undefined })],
      dickens,
    );
    expect(editions.map((e) => e.record.externalId)).toEqual(['730']);
    expect(editions[0]!.work.language).toEqual({ code: 'en', name: 'English' });
  });

  it('matches a work by its Gutenberg id before its title, and splits a subtitle off', () => {
    const [edition] = matchEditions(
      [
        book(23997, 'Eugene Oneguine [Onegin]\nA Romance of Russian Life', {
          translators: [person('Spalding, Henry', 1840, 1910)],
        }),
      ],
      [work('Q181069', 'Eugene Onegin', { gutenbergIds: [23997] })],
      tolstoy,
    );
    expect(edition).toMatchObject({
      title: 'Eugene Oneguine [Onegin]',
      subtitle: 'A Romance of Russian Life',
      work: {
        record: { externalId: 'Q181069' },
        titles: { en: 'Eugene Onegin' },
      },
    });
  });

  it('takes the main language from the works, else the writing languages', () => {
    expect(mainLanguage([work('Q1', 'a')], tolstoy)).toEqual({
      code: 'ru',
      name: 'Russian',
    });
    expect(mainLanguage([], tolstoy)).toEqual({ code: 'fr', name: 'French' });
  });
});

describe('volumes and parts', () => {
  it('gives every volume of a work the work, and keeps one per translator', () => {
    const dante: WriterRef = {
      ...tolstoy,
      names: { en: 'Dante Alighieri' },
      languages: [{ code: 'it', name: 'Italian' }],
    };
    const longfellow = [person('Longfellow, Henry Wadsworth', 1807, 1882)];
    const cary = [person('Cary, Henry Francis', 1772, 1844)];
    const editions = matchEditions(
      [
        book(1001, "Divine Comedy, Longfellow's Translation, Hell", {
          translators: longfellow,
        }),
        book(1002, "Divine Comedy, Longfellow's Translation, Purgatory", {
          translators: longfellow,
        }),
        book(1008, "Divine Comedy, Cary's Translation, Complete", {
          translators: cary,
        }),
        book(8789, 'The Divine Comedy by Dante, Illustrated, Hell, Volume 1', {
          translators: cary,
          categories: ['Poetry'],
        }),
      ],
      [
        work('Q40185', 'Divine Comedy', {
          kind: 'novel',
          language: { code: 'it', name: 'Italian' },
        }),
      ],
      dante,
    );
    expect(
      editions.map((e) => [e.record.externalId, e.work.record.externalId]),
    ).toEqual([
      ['1008', 'Q40185'],
      ['1001', 'Q40185'],
    ]);
    // Wikidata says novel; the catalog shelves the illustrated Cary as poetry.
    expect(
      matchEditions(
        [
          book(8789, 'The Divine Comedy by Dante, Illustrated', {
            translators: cary,
            categories: ['Poetry'],
          }),
        ],
        [work('Q40185', 'Divine Comedy')],
        dante,
      )[0]!.work.kind,
    ).toBe('poem');
  });
});

describe('WriterWorks', () => {
  it('calls a work a novel only when every kind it has is novel', async () => {
    const sparql = vi.fn().mockResolvedValue([
      {
        w: 'Q40185',
        kinds: 'Q8261|Q37484',
        title: 'Divine Comedy',
        sitelinks: '200',
      },
      {
        w: 'Q161531',
        kinds: 'Q8261',
        title: 'War and Peace',
        sitelinks: '150',
        lang: 'ru',
        langLabel: 'Russian',
        pgs: '2600',
        published: '1869',
      },
    ]);
    const works = await new WriterWorks({ sparql } as never).of('Q1');
    expect(works).toEqual([
      expect.objectContaining({ qid: 'Q40185', kind: 'poem' }),
      expect.objectContaining({
        qid: 'Q161531',
        kind: 'novel',
        names: ['war and peace'],
        language: { code: 'ru', name: 'Russian' },
        year: 1869,
        gutenbergIds: [2600],
      }),
    ]);
  });

  it('marks single poems and parts of other works', async () => {
    const sparql = vi.fn().mockResolvedValue([
      { w: 'Q1', kinds: 'Q5185279', title: 'Sonnet 18', whole: 'Q2' },
      { w: 'Q3', kinds: 'Q5185279|Q12106333', title: 'Poems' },
    ]);
    const works = await new WriterWorks({ sparql } as never).of('Q692');
    expect(works).toEqual([
      expect.objectContaining({ qid: 'Q1', partOf: true, singlePoem: true }),
      expect.not.objectContaining({ singlePoem: true }),
    ]);
  });

  it('takes the writing languages, else the spoken ones', async () => {
    const both = vi.fn().mockResolvedValue([
      {
        p: 'http://www.wikidata.org/prop/direct/P6886',
        code: 'ru',
        label: 'Russian',
      },
      { p: 'http://www.wikidata.org/prop/direct/P1412', code: 'fr', label: '' },
    ]);
    expect(
      await new WriterWorks({ sparql: both } as never).languagesOf('Q7200'),
    ).toEqual([{ code: 'ru', name: 'Russian' }]);
    const spoken = vi.fn().mockResolvedValue([
      {
        p: 'http://www.wikidata.org/prop/direct/P1412',
        code: 'fr',
        label: '',
      },
    ]);
    expect(
      await new WriterWorks({ sparql: spoken } as never).languagesOf('Q1'),
    ).toEqual([{ code: 'fr', name: 'fr' }]);
  });
});

describe('GutenbergSource', () => {
  const csv = [
    'Text#,Type,Issued,Title,Language,Authors,Subjects,LoCC,Bookshelves',
    ...Array.from(
      { length: 12 },
      (_, i) =>
        `${100 + i},Text,2001-04-01,Novel ${i},en,"Tolstoy, Leo, graf, 1828-1910; Maude, Aylmer, 1858-1938 [Translator]",,PG,"Category: Novels"`,
    ),
  ].join('\n');

  const setup = (stored: boolean) => {
    const http = {
      chunks: vi.fn(async function* () {
        yield csv;
      }),
    };
    const saved: unknown[] = [];
    const store = {
      load: vi.fn(async () =>
        stored
          ? buildGutenbergIndex(http as never, new Date('2026-12-22'))
          : undefined,
      ),
      save: vi.fn(async (index: unknown) => void saved.push(index)),
    };
    const works = {
      of: vi.fn(async () => []),
      languagesOf: vi.fn(async () => [{ code: 'ru', name: 'Russian' }]),
    };
    const source = new GutenbergSource(
      http as never,
      store as never,
      works as never,
    );
    return { source, http, store, works, saved };
  };

  it("reads the catalog once, saves it, and pages through a writer's books", async () => {
    const { source, store, works, saved } = setup(false);
    const writer = { ...tolstoy, languages: [] };
    const first = await source.editionsBy(writer);
    expect(first.items).toHaveLength(10);
    expect(first.next).toBe('10');
    const second = await source.editionsBy(writer, first.next);
    expect(second.items).toHaveLength(2);
    expect(second.next).toBeUndefined();
    expect(store.save).toHaveBeenCalledTimes(1);
    expect(saved).toHaveLength(1);
    expect(works.languagesOf).toHaveBeenCalledTimes(1);
    expect((await source.editionKeys(writer)).size).toBe(12);
  });

  it('uses the stored catalog, and tries again after a failed read', async () => {
    const { source, store, http } = setup(true);
    store.load.mockRejectedValueOnce(new Error('Redis is down'));
    await expect(source.editionsBy(tolstoy)).rejects.toThrow('Redis is down');
    expect((await source.editionsBy(tolstoy)).items).toHaveLength(10);
    expect(store.save).not.toHaveBeenCalled();
    expect(http.chunks).toHaveBeenCalledTimes(1);
  });
});
