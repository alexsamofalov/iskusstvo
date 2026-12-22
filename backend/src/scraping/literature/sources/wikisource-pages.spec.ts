import { describe, expect, it, vi } from 'vitest';
import type { SourceHttp } from '../../source-http.js';
import type { WikidataWork } from '../writer-works.js';
import {
  reusableTranslators,
  WikisourcePages,
  writesEnglish,
} from './wikisource-pages.js';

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

/** Wikitext of the first section, by page title; absent titles are missing pages. */
const WIKITEXT: Record<string, string> = {
  Smoke:
    '{{header\n | title = Smoke\n | translator = [[Author:Constance Garnett|C. Garnett]]\n}}',
  'Virgin Soil': `{{translations
| original = Новь
}}
* ''[[Virgin Soil (Perry)|Virgin Soil]]'', translated by [[Author:Thomas Sergeant Perry|Perry]]
* ''[[Virgin Soil (Nobody)|Virgin Soil]]'', translated by Someone`,
  'Virgin Soil (Perry)': '{{header\n | title = Virgin Soil\n}}',
  'Dream Tales':
    '{{header\n | title = Dream Tales\n | translator = Constance Garnett\n}}',
  'Dream Tales/Clara Militch': '{{header\n | title = Clara Militch\n}}',
};

/** Author pages' Wikidata items. */
const AUTHORS: Record<string, string> = {
  'Author:Constance Garnett': 'Q3',
  'Author:Thomas Sergeant Perry': 'Q4',
};

function fakeHttp() {
  const json = vi.fn(async (url: string) => {
    const params = new URL(url).searchParams;
    if (params.get('action') === 'parse')
      return params.get('page') === 'Hope'
        ? {
            parse: {
              text: '<span id="ws-author">Emily Dickinson</span><div class="poem"><p>Hope is the thing<br />with feathers</p></div>',
            },
          }
        : { parse: { text: '<p>Chapter I</p>' } };
    const titles = (params.get('titles') ?? '').split('|');
    if (params.get('prop') === 'pageprops')
      return {
        query: {
          normalized: [
            { from: 'Author:Nobody_Here', to: 'Author:Nobody Here' },
          ],
          pages: titles.map((title) =>
            AUTHORS[title]
              ? { title, pageprops: { wikibase_item: AUTHORS[title] } }
              : { title, missing: true },
          ),
        },
      };
    return {
      query: {
        redirects: [{ from: 'Old Smoke', to: 'Smoke' }],
        pages: titles
          .map((t) => (t === 'Old Smoke' ? 'Smoke' : t))
          .map((title) =>
            WIKITEXT[title] === undefined
              ? { title, missing: true }
              : {
                  title,
                  revisions: [
                    { slots: { main: { content: WIKITEXT[title] } } },
                  ],
                },
          ),
      },
    };
  });
  return { json } as unknown as SourceHttp & { json: typeof json };
}

const deathsSparql = vi.fn(async (query: string) => {
  if (query.includes('wdt:P570'))
    return [
      { t: 'Q3', year: '1946' },
      { t: 'Q4', year: '1928' },
    ];
  return [];
});

describe('WikisourcePages', () => {
  it('finds the en.wikisource pages of works and editions, with their translators', async () => {
    const smoke = work('Q1', 'Smoke');
    const anna = work('Q2', 'Anna Karenina');
    const sparql = vi.fn().mockResolvedValue([
      { w: 'Q1', page: 'https://en.wikisource.org/wiki/Smoke' },
      {
        w: 'Q2',
        page: 'https://en.wikisource.org/wiki/Anna_Karenina_(Garnett)',
        trs: 'Constance Garnett@1946|?@',
      },
      { w: 'Q2', page: 'https://ru.wikisource.org/wiki/Anna' },
      { w: 'Q9', page: 'https://en.wikisource.org/wiki/Other' },
    ]);
    const pages = await new WikisourcePages(fakeHttp(), {
      sparql,
    } as never).pagesOf([smoke, anna]);
    expect(pages).toEqual([
      { work: smoke, title: 'Smoke' },
      {
        work: anna,
        title: 'Anna Karenina (Garnett)',
        translators: [
          { name: 'Constance Garnett', death: 1946 },
          { name: '?', death: null },
        ],
      },
    ]);
  });

  it('expands version lists and reads translators from headers and Author pages', async () => {
    const smoke = work('Q1', 'Smoke');
    const soil = work('Q5', 'Virgin Soil');
    const clara = work('Q6', 'Clara Militch');
    const known = { name: 'Aylmer Maude', death: 1938 };
    const pages = new WikisourcePages(fakeHttp(), {
      sparql: deathsSparql,
    } as never);
    const expanded = await pages.expand([
      { work: smoke, title: 'Old Smoke' },
      { work: soil, title: 'Virgin Soil' },
      { work: clara, title: 'Dream Tales/Clara Militch' },
      { work: smoke, title: 'Smoke (Maude)', translators: [known] },
      { work: smoke, title: 'Gone' },
    ]);
    expect(expanded).toEqual(
      expect.arrayContaining([
        { work: smoke, title: 'Smoke (Maude)', translators: [known] },
        {
          work: smoke,
          title: 'Old Smoke',
          translators: [{ name: 'Constance Garnett', death: 1946 }],
        },
        {
          work: soil,
          title: 'Virgin Soil (Perry)',
          translators: [{ name: 'Thomas Sergeant Perry', death: 1928 }],
        },
        {
          work: clara,
          title: 'Dream Tales/Clara Militch',
          translators: [{ name: 'Constance Garnett', death: 1946 }],
        },
      ]),
    );
    // A listed version nobody transcribed is left out, and so is a page that is gone.
    expect(expanded.map((p) => p.title)).not.toContain('Virgin Soil (Nobody)');
    expect(expanded.map((p) => p.title)).not.toContain('Gone');
    expect(expanded).toHaveLength(4);
  });

  it('reads a poem page and the author its header names', async () => {
    const pages = new WikisourcePages(fakeHttp(), { sparql: vi.fn() } as never);
    expect(await pages.poemOf('Hope')).toEqual({
      text: 'Hope is the thing\nwith feathers',
      author: 'Emily Dickinson',
    });
    expect(await pages.poemOf('Prose')).toBeUndefined();
  });
});

describe('reuse of a page', () => {
  const english = work('Q1', 'Hope', {
    language: { code: 'en', name: 'English' },
  });
  const russian = work('Q2', 'The Sail');

  it('needs no translator for an English original, else dead ones only', () => {
    expect(
      reusableTranslators({ work: english, title: 'Hope' }, false),
    ).toEqual([]);
    expect(
      reusableTranslators({ work: russian, title: 'The Sail' }, false),
    ).toBe(undefined);
    const dead = [{ name: 'John Bowring', death: 1872 }];
    expect(
      reusableTranslators(
        { work: russian, title: 'The Sail', translators: dead },
        false,
      ),
    ).toEqual(dead);
    expect(
      reusableTranslators(
        {
          work: russian,
          title: 'The Sail',
          translators: [...dead, { name: 'Babette Deutsch', death: 1982 }],
        },
        false,
      ),
    ).toBe(undefined);
    const unknown = work('Q3', 'Untitled', { language: undefined });
    expect(reusableTranslators({ work: unknown, title: 'U' }, true)).toEqual(
      [],
    );
  });

  it('takes a writer with no recorded language to write English', () => {
    const writer = {
      artistId: 'a',
      slug: 'a',
      wikidataId: null,
      names: {},
      sourceIds: {},
      birthYear: null,
      deathYear: null,
    };
    expect(writesEnglish({ ...writer, languages: [] })).toBe(true);
    expect(
      writesEnglish({ ...writer, languages: [{ code: 'ru', name: '' }] }),
    ).toBe(false);
  });
});
