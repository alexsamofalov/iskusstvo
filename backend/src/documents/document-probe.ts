import { getDocumentProxy } from 'unpdf';
import type { DocumentFormat } from '../db/schema/index.js';
import { InvalidMediaError } from '../uploads/media-import.js';
import { countWords } from './word-count.js';

/** Not a pdf or an epub, or one we can't read: another attempt can't help. */
export class InvalidDocumentError extends InvalidMediaError {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidDocumentError';
  }
}

export interface DocumentInfo {
  format: DocumentFormat;
  /** PDF only; null for an epub (it reflows, so it has no fixed pages). */
  pageCount: number | null;
  /** Words a reader reads in it; null when the text couldn't be read (the file still is). */
  wordCount: number | null;
}

/** A book whose text can't be read is still a book: its reading time is left unknown. */
const wordsOf = (body: Uint8Array, format: DocumentFormat) =>
  countWords(body, format).catch(() => null);

const PDF_MAGIC = Buffer.from('%PDF-');
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const EPUB_MIMETYPE = 'application/epub+zip';

/**
 * An EPUB is a zip whose first entry must be an uncompressed file named `mimetype` holding
 * `application/epub+zip` (EPUB OCF spec), so the first bytes say it without unzipping:
 * local header (30 bytes), then the name, then the extra field, then the content.
 */
function isEpub(body: Uint8Array): boolean {
  const buf = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  if (buf.length < 30 || !buf.subarray(0, 4).equals(ZIP_MAGIC)) return false;
  const nameLength = buf.readUInt16LE(26);
  const extraLength = buf.readUInt16LE(28);
  const name = buf.toString('latin1', 30, 30 + nameLength);
  const start = 30 + nameLength + extraLength;
  const content = buf.toString('latin1', start, start + EPUB_MIMETYPE.length);
  return name === 'mimetype' && content === EPUB_MIMETYPE;
}

/**
 * Tells a pdf from an epub by its bytes (never the file name or the Content-Type), counts the
 * words in it and, for a pdf, reads how many pages it has.
 * @throws InvalidDocumentError for anything else, or a pdf that can't be read
 */
export async function probeDocument(body: Uint8Array): Promise<DocumentInfo> {
  const head = Buffer.from(
    body.buffer,
    body.byteOffset,
    Math.min(body.byteLength, 1024),
  );
  // A PDF may have a few bytes of junk before its header; readers accept it within 1 KB.
  if (head.includes(PDF_MAGIC)) {
    let pageCount: number;
    try {
      // pdf.js may take over the buffer, so give it a copy.
      const pdf = await getDocumentProxy(new Uint8Array(body));
      pageCount = pdf.numPages;
      await pdf.loadingTask.destroy();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new InvalidDocumentError(`Not a readable pdf file: ${reason}`);
    }
    if (pageCount < 1) throw new InvalidDocumentError('The pdf has no pages');
    return { format: 'pdf', pageCount, wordCount: await wordsOf(body, 'pdf') };
  }
  if (isEpub(body))
    return {
      format: 'epub',
      pageCount: null,
      wordCount: await wordsOf(body, 'epub'),
    };
  throw new InvalidDocumentError('Not a pdf or epub file');
}
