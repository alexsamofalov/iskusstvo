import { describe, expect, it, vi } from 'vitest';
import type { WriterRef } from '../literature-source.js';
import { editionKey } from '../translators.js';
import type { WikidataWork } from '../writer-works.js';
import {
  bookTitle,
  namesIn,
  parseHeader,
  wikisourcePageUrl,
  type WikisourcePage,
} from './wikisource-pages.js';
import {
  toEditions,
  WikisourceSource,
  wsExportUrl,
} from './wikisource.source.js';

const turgenev: WriterRef = {
  artistId: 'a1',
  slug: 'ivan-turgenev',
  wikidataId: 'Q42831',
  names: { en: 'Ivan Turgenev' },
  birthYear: 1818,
  deathYear: 1883,
  sourceIds: {},
  languages: [{ code: 'ru', name: 'Russian' }],
};

const work = (qid: string, title: string, extra: Partial<WikidataWork> = {}) =>
  ({
    qid,
    kind: 'novel',
    title,
    names: [],
    language: { code: 'ru', name: 'Russian' },
    sitelinks: 50,
    gutenbergIds: [],
    ...extra,
  }) satisfies WikidataWork;

const garnett = { name: 'Constance Garnett', death: 1946 };

describe('Wikisource pages', () => {
  it('reads the translator of a text and the versions of a work', () => {
    expect(
      parseHeader(`{{header
 | title      = A House of Gentlefolk
 | author     = Ivan Turgenev
 | translator = Constance Garnett
}}`),
    ).toEqual({ type: 'text', translators: ['Constance Garnett'] });
    expect(
      parseHeader(`{{translations
| original = Новь
}}

* ''[[Virgin Soil (Perry)|Virgin Soil]]'' (1877), translated by [[Author:Thomas Sergeant Perry|Thomas Sergeant Perry]] {{ext scan link|https://archive.org/x}}
* ''[[Virgin Soil (Garnett)|Virgin Soil]]'' (1920), translated by Constance Garnett and [[Author:Edward Garnett|E. Garnett]]
* [[Portal:Russian literature]]`),
    ).toEqual({
      type: 'list',
      items: [
        {
          title: 'Virgin Soil (Perry)',
          translators: ['Thomas Sergeant Perry'],
        },
        { title: 'Virgin Soil (Garnett)', translators: ['Edward Garnett'] },
      ],
    });
    expect(parseHeader('Just text')).toEqual({ type: 'none' });
    expect(
      parseHeader(`{{ShakespeareSonnetVersions|18|additional=
* "[[Golden Treasury of English Songs and Lyrics/Book 1/Poem 18|Poem XVIII]]," in the ''[[Golden Treasury of English Songs and Lyrics]]''}}`),
    ).toEqual({
      type: 'list',
      items: [
        {
          title: 'Golden Treasury of English Songs and Lyrics/Book 1/Poem 18',
          translators: [],
        },
      ],
    });
  });

  it('names the translators of a header line', () => {
    expect(namesIn(' Aylmer Maude and Louise Maude')).toEqual([
      'Aylmer Maude',
      'Louise Maude',
    ]);
    expect(namesIn(' unknown')).toEqual([]);
  });

  it('titles a book and links its page and its epub', () => {
    expect(bookTitle('Smoke (Turgenev)')).toBe('Smoke');
    expect(bookTitle('Peasants (Chekhov/Garnett)')).toBe('Peasants');
    expect(bookTitle('Hadji Murad and Other Stories/Hadji Murad')).toBe(
      'Hadji Murad',
    );
    expect(wikisourcePageUrl('Anna Karenina (Dole)')).toBe(
      'https://en.wikisource.org/wiki/Anna_Karenina_(Dole)',
    );
    expect(wsExportUrl('War and Peace (Tolstoy)')).toBe(
      'https://ws-export.wmcloud.org/?format=epub-3&lang=en&page=War_and_Peace_(Tolstoy)',
    );
  });
});

describe('Wikisource editions', () => {
  const smoke = work('Q1', 'Smoke');
  const fathers = work('Q2', 'Fathers and Sons');
  const prose = work('Q3', 'Alms', { kind: 'poem' });
  const works = [fathers, smoke, prose];

  it('takes public domain translations, best-known work first, once each', () => {
    const pages: WikisourcePage[] = [
      { work: smoke, title: 'Smoke (Turgenev)', translators: [garnett] },
      {
        work: fathers,
        title: 'Fathers and Sons (Hare)',
        translators: [{ name: 'Richard Hare', death: 1966 }],
      },
      { work: fathers, title: 'Fathers and Sons' },
      {
        work: fathers,
        title: 'Fathers and Sons (Schuyler)',
        translators: [{ name: 'Eugene Schuyler', death: 1890 }],
      },
      { work: smoke, title: 'Smoke (Zed)', translators: [garnett] },
    ];
    const editions = toEditions(pages, works, turgenev, new Set());
    expect(editions.map((e) => e.record.externalId)).toEqual([
      'en:Fathers and Sons (Schuyler)',
      'en:Smoke (Turgenev)',
    ]);
    expect(editions[1]).toMatchObject({
      title: 'Smoke',
      languageCode: 'en',
      work: {
        record: { source: 'wikidata', externalId: 'Q1' },
        kind: 'novel',
        language: { code: 'ru' },
      },
      document: { license: 'pd', credit: 'Wikisource' },
    });
  });

  it('leaves out what Gutenberg has, and single poems (their texts are kept instead)', () => {
    const pages: WikisourcePage[] = [
      { work: smoke, title: 'Smoke (Turgenev)', translators: [garnett] },
      {
        work: prose,
        title: 'Dream Tales and Prose Poems/Alms',
        translators: [garnett],
      },
    ];
    const taken = new Set([editionKey('Q1', ['Garnett, Constance'])]);
    expect(toEditions(pages, works, turgenev, taken)).toEqual([]);
    const sonnet = work('Q18', 'Sonnet 18', {
      kind: 'poem',
      language: { code: 'en', name: 'English' },
      partOf: true,
    });
    const song = work('Q19', 'A Song', {
      kind: 'poem',
      language: { code: 'en', name: 'English' },
      singlePoem: true,
    });
    expect(
      toEditions(
        [{ work: song, title: 'A Song' }],
        [song],
        turgenev,
        new Set(),
      ),
    ).toEqual([]);
    expect(
      toEditions(
        [{ work: sonnet, title: 'Sonnet 18 (Shakespeare)' }],
        [sonnet],
        turgenev,
        new Set(),
      ),
    ).toEqual([]);
  });

  it('needs no translator for an English original', () => {
    const english = work('Q9', 'Middlemarch', {
      language: { code: 'en', name: 'English' },
    });
    const editions = toEditions(
      [{ work: english, title: 'Middlemarch' }],
      [english],
      { ...turgenev, languages: [{ code: 'en', name: 'English' }] },
      new Set(),
    );
    expect(editions.map((e) => e.title)).toEqual(['Middlemarch']);
  });
});

describe('WikisourceSource', () => {
  it("pages through a writer's editions, leaving out what Gutenberg has", async () => {
    const novels = Array.from({ length: 12 }, (_, i) =>
      work(`Q${i + 1}`, `Novel ${i}`),
    );
    const pageList = novels.map((w) => ({
      work: w,
      title: w.title,
      translators: [garnett],
    }));
    const pages = {
      pagesOf: vi.fn(async () => pageList),
      expand: vi.fn(async (p: unknown) => p),
    };
    const writerWorks = { of: vi.fn(async () => novels), languagesOf: vi.fn() };
    const gutenberg = {
      editionKeys: vi.fn(
        async () => new Set([editionKey('Q1', ['Garnett, Constance'])]),
      ),
    };
    const source = new WikisourceSource(
      pages as never,
      writerWorks as never,
      gutenberg as never,
    );
    const first = await source.editionsBy(turgenev);
    expect(first.items).toHaveLength(10);
    expect(first.items[0]!.title).toBe('Novel 1');
    expect(first.next).toBe('10');
    const second = await source.editionsBy(turgenev, first.next);
    expect(second.items.map((e) => e.title)).toEqual(['Novel 11']);
    expect(second.next).toBeUndefined();
    expect(pages.pagesOf).toHaveBeenCalledTimes(1);
    expect(writerWorks.languagesOf).not.toHaveBeenCalled();
    expect(
      await source.editionsBy({ ...turgenev, artistId: 'b', wikidataId: null }),
    ).toEqual({
      items: [],
    });
  });
});
