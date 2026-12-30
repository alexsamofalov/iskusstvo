import {
  makeEpub,
  makePdf,
  makePlainZip,
} from '../../test/helpers/documents.js';
import { silentMp3 } from '../../test/helpers/mp3.js';
import { InvalidDocumentError, probeDocument } from './document-probe.js';

describe('probeDocument', () => {
  it('reads the page count of a pdf', async () => {
    expect(await probeDocument(makePdf(1))).toEqual({
      format: 'pdf',
      pageCount: 1,
      wordCount: 0,
    });
    expect(await probeDocument(makePdf(12))).toEqual({
      format: 'pdf',
      pageCount: 12,
      wordCount: 0,
    });
    expect(await probeDocument(makePdf(2, 'Call me Ishmael'))).toMatchObject({
      wordCount: 6,
    });
  });

  it('recognizes an epub from its first zip entry', async () => {
    expect(await probeDocument(makeEpub())).toEqual({
      format: 'epub',
      pageCount: null,
      // No package document: still a book, with its words unknown.
      wordCount: null,
    });
    const chapters = [
      { href: 'one.xhtml', body: '<p>It was the best of times</p>' },
    ];
    expect(await probeDocument(makeEpub(chapters))).toMatchObject({
      format: 'epub',
      wordCount: 6,
    });
  });

  it.each([
    ['a zip that is not an epub', makePlainZip()],
    ['an mp3', silentMp3(5)],
    ['text', Buffer.from('just some text')],
    ['nothing', Buffer.alloc(0)],
  ])('refuses %s', async (_name, body) => {
    await expect(probeDocument(body)).rejects.toBeInstanceOf(
      InvalidDocumentError,
    );
  });

  it('refuses a pdf header with nothing readable behind it', async () => {
    await expect(
      probeDocument(Buffer.from('%PDF-1.4\ngarbage')),
    ).rejects.toThrow(/Not a readable pdf|no pages/);
  });
});
