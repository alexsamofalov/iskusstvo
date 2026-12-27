import { makeEpub, makePdf } from '../../test/helpers/documents.js';
import {
  chapterText,
  countWords,
  countWordsIn,
  readingMinutes,
  WORDS_PER_MINUTE,
  withoutGutenbergFrame,
} from './word-count.js';

describe('countWordsIn', () => {
  it('counts words, with apostrophes and digits inside', () => {
    expect(countWordsIn("Don't o’er-leap 1812, —  it's  Tolstoy's!")).toBe(6);
    expect(countWordsIn('Мир и война')).toBe(3);
    expect(countWordsIn(' — … ')).toBe(0);
  });

  it("leaves out Project Gutenberg's header and footer", () => {
    const text = `Licence words here
*** START OF THE PROJECT GUTENBERG EBOOK WAR AND PEACE ***
one two three
*** END OF THE PROJECT GUTENBERG EBOOK WAR AND PEACE ***
more licence words`;
    expect(withoutGutenbergFrame(text).trim()).toBe('one two three');
    expect(countWordsIn(text)).toBe(3);
    expect(
      countWordsIn('*** START OF THIS PROJECT GUTENBERG EBOOK X *** a b'),
    ).toBe(2);
    expect(
      countWordsIn('a b *** END OF THE PROJECT GUTENBERG EBOOK X *** c'),
    ).toBe(2);
  });
});

describe('chapterText', () => {
  it('keeps what a reader sees, and ends words at elements', () => {
    const text = chapterText(
      '<html><head><title>Title</title><style>p{}</style></head><body>' +
        '<section id="pg-header"><p>Gutenberg header</p></section>' +
        '<p>one</p><p>two&nbsp;three<br/>four</p><script>var x;</script>' +
        '<section id="pg-footer">licence</section></body></html>',
    );
    expect(countWordsIn(text)).toBe(4);
    expect(text).not.toMatch(/Gutenberg|Title|licence|var/);
  });
});

describe('readingMinutes', () => {
  it('reads WORDS_PER_MINUTE a minute, at least one for any text, none without', () => {
    expect(readingMinutes(0)).toBeNull();
    expect(readingMinutes(3)).toBe(1);
    expect(readingMinutes(WORDS_PER_MINUTE * 90)).toBe(90);
    expect(readingMinutes(WORDS_PER_MINUTE * 90 + 100)).toBe(90);
  });
});

describe('countWords', () => {
  it("counts an epub's spine, in reading order, without non-linear chapters", async () => {
    const epub = makeEpub([
      { href: 'text/one.xhtml', body: '<p>one two</p>' },
      { href: 'notes.xhtml', body: '<p>never counted here</p>', linear: false },
      { href: '../cover%20page.xhtml', body: '<p>three</p>' },
    ]);
    expect(await countWords(epub, 'epub')).toBe(3);
  });

  it('refuses an epub without a package document', async () => {
    await expect(countWords(makeEpub(), 'epub')).rejects.toThrow(
      /package document/,
    );
  });

  it("counts a pdf's text on every page", async () => {
    expect(await countWords(makePdf(3, 'Call me Ishmael'), 'pdf')).toBe(9);
    expect(await countWords(makePdf(2), 'pdf')).toBe(0);
  });
});
