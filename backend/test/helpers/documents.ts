import { crc32 } from 'node:zlib';

/**
 * A valid pdf with `pages` A4 pages, with a correct cross-reference table: blank, or with a
 * line of `text` on each (ASCII, no parentheses).
 */
export function makePdf(pages = 3, text?: string): Buffer {
  const objects: string[] = [];
  const kids = Array.from({ length: pages }, (_, i) => `${i + 3} 0 R`).join(
    ' ',
  );
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`);
  const font = 3 + pages;
  const stream = text && `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  for (let i = 0; i < pages; i++)
    objects.push(
      stream
        ? `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${font + 1} 0 R >>`
        : '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>',
    );
  if (stream) {
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    objects.push(
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  }

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets)
    out += `${String(offset).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** A zip of stored (uncompressed) entries, in order. */
function zip(entries: [name: string, content: string][]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of entries) {
    const data = Buffer.from(text);
    const nameBuf = Buffer.from(name);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

export interface EpubChapter {
  /** Its path from the package document, e.g. `text/one.xhtml` or `../one.xhtml`. */
  href: string;
  body: string;
  linear?: boolean;
}

/**
 * A minimal epub: the mimetype entry first (as the spec requires), then a container. With
 * `chapters`, also a package document at `OEBPS/book.opf` listing them in its spine, and the
 * chapters as XHTML; without, no package document.
 */
export function makeEpub(chapters?: EpubChapter[]): Buffer {
  const opfPath = chapters ? 'OEBPS/book.opf' : 'book.opf';
  const entries: [string, string][] = [
    ['mimetype', 'application/epub+zip'],
    [
      'META-INF/container.xml',
      `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="${opfPath}" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    ],
  ];
  if (chapters) {
    const items = chapters
      .map(
        (c, i) =>
          `<item id="c${i}" href="${c.href}" media-type="application/xhtml+xml"/>`,
      )
      .join('');
    const spine = chapters
      .map(
        (c, i) =>
          `<itemref idref="c${i}"${c.linear === false ? ' linear="no"' : ''}/>`,
      )
      .join('');
    entries.push([
      opfPath,
      `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><manifest>${items}</manifest><spine>${spine}</spine></package>`,
    ]);
    for (const c of chapters) {
      const path = new URL(c.href, 'http://x/OEBPS/').pathname.slice(1);
      entries.push([
        decodeURIComponent(path),
        `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Not counted</title></head><body>${c.body}</body></html>`,
      ]);
    }
  }
  return zip(entries);
}

/** A zip that is not an epub (its first entry is something else). */
export const makePlainZip = () => zip([['readme.txt', 'hello']]);
