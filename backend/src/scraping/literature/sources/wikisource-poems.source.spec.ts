import { describe, expect, it } from 'vitest';
import type { WriterRef } from '../literature-source.js';
import type { WikidataWork } from '../writer-works.js';
import { pageAuthor, poemText } from './wikisource-pages.js';
import { toPoemCandidates } from './wikisource-poems.source.js';

const lermontov: WriterRef = {
  artistId: 'a1',
  slug: 'mikhail-lermontov',
  wikidataId: 'Q46599',
  names: { en: 'Mikhail Lermontov' },
  birthYear: 1814,
  deathYear: 1841,
  sourceIds: {},
  languages: [{ code: 'ru', name: 'Russian' }],
};

const poem = (qid: string, title: string, extra: Partial<WikidataWork> = {}) =>
  ({
    qid,
    kind: 'poem',
    title,
    names: [],
    language: { code: 'ru', name: 'Russian' },
    sitelinks: 20,
    gutenbergIds: [],
    singlePoem: true,
    ...extra,
  }) satisfies WikidataWork;

describe('poem text', () => {
  it('keeps the lines and stanzas of the poem blocks, nothing else', () => {
    const html = `<div class="wst-header">How slow the Wind</div>
<div class="poem">
<p>How slow the Wind —<br />
how slow the sea —<span class="pagenum">12</span><br />
how late their Feathers be!<sup class="reference"><a>[1]</a></sup>
</p>
<p>A &amp; B&#160;&#8217;tis<br /></p>
</div>
<table class="ws-noexport"><tr><td>Poetry by Emily Dickinson</td></tr></table>`;
    expect(poemText(html)).toBe(
      'How slow the Wind —\nhow slow the sea —\nhow late their Feathers be!\n\nA & B ’tis',
    );
  });

  it('leaves out the styles inside a poem block, and reads the header author', () => {
    const html =
      '<span id="ws-author">Emily Dickinson</span><div class="poem"><style>.x{float:left}</style><p>Hope is the thing<br />with feathers</p></div>';
    expect(poemText(html)).toBe('Hope is the thing\nwith feathers');
    expect(pageAuthor(html)).toBe('Emily Dickinson');
  });

  it('gives nothing for a page with no poem block', () => {
    expect(poemText('<p>Chapter I</p><div class="prose">Text</div>')).toBe(
      undefined,
    );
  });

  it('reads a poem block holding other blocks to its end', () => {
    expect(
      poemText(
        '<div class="poem"><div style="x"><p>One<br />Two</p></div><p>Three</p></div><p>Notes</p>',
      ),
    ).toBe('One\nTwo\n\nThree');
  });
});

describe('poem candidates', () => {
  const sail = poem('Q1', 'The Sail');
  const angel = poem('Q2', 'The Angel');
  const works = [sail, angel];

  it('takes one public domain translation per poem, best-known first', () => {
    const candidates = toPoemCandidates(
      [
        {
          work: angel,
          title: 'Modern Russian Poetry/The Angel',
          translators: [{ name: 'Babette Deutsch', death: 1982 }],
        },
        {
          work: sail,
          title: 'The Sail (Lermontov, Bowring)',
          translators: [{ name: 'John Bowring', death: 1872 }],
        },
        {
          work: sail,
          title: 'The Sail (Lermontov, Other)',
          translators: [{ name: 'Someone', death: 1900 }],
        },
      ],
      works,
      lermontov,
    );
    expect(candidates.map((c) => c.page.title)).toEqual([
      'The Sail (Lermontov, Bowring)',
    ]);
    expect(candidates[0]!.edition).toMatchObject({
      record: {
        source: 'wikisource',
        externalId: 'en:The Sail (Lermontov, Bowring)',
      },
      title: 'The Sail',
      languageCode: 'en',
      work: {
        kind: 'poem',
        record: { source: 'wikidata', externalId: 'Q1' },
        language: { code: 'ru' },
      },
    });
  });

  it('needs no translator for a poem written in English', () => {
    const wind = poem('Q9', 'How slow the Wind', {
      language: { code: 'en', name: 'English' },
    });
    expect(
      toPoemCandidates([{ work: wind, title: 'How slow the Wind—' }], [wind], {
        ...lermontov,
        languages: [{ code: 'en', name: 'English' }],
      }).map((c) => c.edition.title),
    ).toEqual(['How slow the Wind']);
  });
});
