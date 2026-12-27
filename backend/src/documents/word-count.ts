import { Parser } from 'htmlparser2';
import JSZip from 'jszip';
import { extractText, getDocumentProxy } from 'unpdf';
import type { DocumentFormat } from '../db/schema/index.js';

/**
 * Words a minute an adult reads in English, silently: 238 for non-fiction and 260 for
 * fiction (Brysbaert 2019, a review of 190 studies). The slower one, as poems and older prose
 * are among the books.
 */
export const WORDS_PER_MINUTE = 238;

/**
 * Minutes to read this many words: at least one for a book with any text, null for none
 * (a scanned pdf has no text to count). syncReadingMinutes() does the same in SQL.
 */
export function readingMinutes(words: number): number | null {
  return words > 0 ? Math.max(1, Math.round(words / WORDS_PER_MINUTE)) : null;
}

/** A word: letters or digits, with apostrophes inside ("don't", "o’er"). */
const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

export function countWordsIn(text: string): number {
  return withoutGutenbergFrame(text).match(WORD)?.length ?? 0;
}

const START = /\*{3}\s*START OF (?:THE|THIS) PROJECT GUTENBERG[^*]*\*{3}/i;
const END = /\*{3}\s*END OF (?:THE|THIS) PROJECT GUTENBERG[^*]*\*{3}/i;

/**
 * The book between Project Gutenberg's "*** START OF …" and "*** END OF …" lines, when it has
 * them: older files have no ids on their header and licence, only these lines.
 */
export function withoutGutenbergFrame(text: string): string {
  const start = START.exec(text);
  const from = start ? start.index + start[0].length : 0;
  const end = END.exec(text.slice(from));
  return end ? text.slice(from, from + end.index) : text.slice(from);
}

/** What a reader never sees: markup that isn't text, and Gutenberg's header and footer. */
const SKIPPED_TAGS = new Set([
  'head',
  'script',
  'style',
  'svg',
  'math',
  'noscript',
]);
const SKIPPED_IDS = /^pg-(header|footer)$/;

/** The text a reader sees in one XHTML chapter. */
export function chapterText(xhtml: string): string {
  const parts: string[] = [];
  let skipping = 0;
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        if (
          skipping ||
          SKIPPED_TAGS.has(name) ||
          SKIPPED_IDS.test(attributes.id ?? '')
        )
          skipping++;
      },
      onclosetag() {
        if (skipping) skipping--;
      },
      ontext(text) {
        if (!skipping) parts.push(text);
      },
    },
    // XHTML: `<pre/>` closes itself, and entities decode.
    { recognizeSelfClosing: true, decodeEntities: true },
  );
  parser.write(xhtml);
  parser.end();
  // Elements end words: "<p>one</p><p>two</p>" is two words, not "onetwo".
  return parts.join(' ');
}

/** Resolves `href` from the OPF's folder, as zip paths. */
function resolve(base: string, href: string): string {
  const parts = (base + decodeURIComponent(href.split('#')[0]!)).split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

const attr = (tag: string, name: string) =>
  new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1];

/** The epub's chapters in reading order (the spine, without non-linear items). */
async function epubText(body: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(body);
  const container = await zip.file('META-INF/container.xml')?.async('string');
  const opfPath =
    container &&
    attr(/<rootfile\b[^>]*>/i.exec(container)?.[0] ?? '', 'full-path');
  const opf = opfPath && (await zip.file(opfPath)?.async('string'));
  if (!opf) throw new Error('The epub has no package document');
  const base = opfPath.includes('/')
    ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1)
    : '';
  const manifest = new Map<string, string>();
  for (const [tag] of opf.matchAll(/<item\b[^>]*>/gi)) {
    const id = attr(tag, 'id');
    const href = attr(tag, 'href');
    if (id && href) manifest.set(id, href);
  }
  const texts: string[] = [];
  for (const [tag] of opf.matchAll(/<itemref\b[^>]*>/gi)) {
    if (attr(tag, 'linear') === 'no') continue;
    const href = manifest.get(attr(tag, 'idref') ?? '');
    const chapter =
      href && (await zip.file(resolve(base, href))?.async('string'));
    if (chapter) texts.push(chapterText(chapter));
  }
  return texts.join('\n');
}

async function pdfText(body: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(body));
  try {
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

/** How many words a reader reads in the book file. */
export async function countWords(
  body: Uint8Array,
  format: DocumentFormat,
): Promise<number> {
  return countWordsIn(
    format === 'epub' ? await epubText(body) : await pdfText(body),
  );
}
