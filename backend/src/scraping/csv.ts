/**
 * Rows of a CSV file (RFC 4180: quoted fields may hold commas, quotes and line breaks) as its
 * text arrives, chunk by chunk, so a large data dump is never held whole.
 */
export async function* csvRows(
  chunks: AsyncIterable<string>,
): AsyncGenerator<string[]> {
  let row: string[] = [];
  let field = '';
  let quoted = false;
  // A quote at the end of a chunk: the end of the field, or the first of an escaped pair.
  let pendingQuote = false;
  for await (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i]!;
      if (pendingQuote) {
        pendingQuote = false;
        if (c === '"') {
          field += '"';
          continue;
        }
        quoted = false;
      }
      if (quoted) {
        if (c !== '"') field += c;
        else if (i + 1 === chunk.length) pendingQuote = true;
        else if (chunk[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else if (c === '"' && field === '') quoted = true;
      else if (c === ',') {
        row.push(field);
        field = '';
      } else if (c === '\n') {
        row.push(field.endsWith('\r') ? field.slice(0, -1) : field);
        yield row;
        row = [];
        field = '';
      } else field += c;
    }
  }
  if (field !== '' || row.length) {
    row.push(field.endsWith('\r') ? field.slice(0, -1) : field);
    yield row;
  }
}

/** Rows of a CSV file with a header line, as objects keyed by column name. */
export async function* csvRecords(
  chunks: AsyncIterable<string>,
): AsyncGenerator<Record<string, string>> {
  let header: string[] | undefined;
  for await (const row of csvRows(chunks)) {
    if (!header) {
      header = row.map((h) => h.replace(/^﻿/, ''));
      continue;
    }
    const record: Record<string, string> = {};
    header.forEach((name, i) => (record[name] = row[i] ?? ''));
    yield record;
  }
}
