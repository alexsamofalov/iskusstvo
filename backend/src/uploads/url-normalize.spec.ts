import {
  InvalidSourceUrlError,
  MAX_URL_LENGTH,
  normalizeSourceUrl,
} from './url-normalize.js';

describe('normalizeSourceUrl', () => {
  it.each([
    [
      'lowercases scheme and host',
      'HTTPS://Upload.WIKIMEDIA.org/a/B.jpg',
      'https://upload.wikimedia.org/a/B.jpg',
    ],
    [
      'keeps path case',
      'https://example.com/Paintings/Ninth-Wave.JPG',
      'https://example.com/Paintings/Ninth-Wave.JPG',
    ],
    [
      'drops the fragment',
      'https://example.com/a.jpg#zoom',
      'https://example.com/a.jpg',
    ],
    [
      'drops default https port',
      'https://example.com:443/a.jpg',
      'https://example.com/a.jpg',
    ],
    [
      'drops default http port',
      'http://example.com:80/a.jpg',
      'http://example.com/a.jpg',
    ],
    [
      'keeps non-default port',
      'https://example.com:8443/a.jpg',
      'https://example.com:8443/a.jpg',
    ],
    [
      'keeps the query string',
      'https://cdn.example.com/img?id=42&w=2000',
      'https://cdn.example.com/img?id=42&w=2000',
    ],
    [
      'trims whitespace',
      '  https://example.com/a.jpg \n',
      'https://example.com/a.jpg',
    ],
    [
      'removes trailing dot of host',
      'https://example.com./a.jpg',
      'https://example.com/a.jpg',
    ],
    [
      'punycodes IDN hosts',
      'https://пример.рф/картина.jpg',
      'https://xn--e1afmkfd.xn--p1ai/%D0%BA%D0%B0%D1%80%D1%82%D0%B8%D0%BD%D0%B0.jpg',
    ],
    ['adds root path', 'https://example.com', 'https://example.com/'],
    [
      'resolves dot segments',
      'https://example.com/a/../b/./c.jpg',
      'https://example.com/b/c.jpg',
    ],
  ])('%s', (_name, input, expected) => {
    expect(normalizeSourceUrl(input)).toBe(expected);
  });

  it('maps equivalent spellings to the same key (dedup)', () => {
    const variants = [
      'https://Example.com/a.jpg',
      'https://example.com:443/a.jpg',
      'https://example.com/a.jpg#x',
      ' https://example.com./a.jpg',
    ];
    expect(new Set(variants.map(normalizeSourceUrl))).toEqual(
      new Set(['https://example.com/a.jpg']),
    );
  });

  it.each([
    ['empty', '   ', /empty/],
    ['not a URL', 'not a url', /not valid/],
    ['relative', '/images/a.jpg', /not valid/],
    ['ftp', 'ftp://example.com/a.jpg', /http and https/],
    ['file', 'file:///etc/passwd', /http and https/],
    ['data', 'data:image/png;base64,AAAA', /http and https/],
    ['javascript', 'javascript:alert(1)', /http and https/],
    ['credentials', 'https://user:pass@example.com/a.jpg', /credentials/],
    ['username only', 'https://user@example.com/a.jpg', /credentials/],
  ])('rejects %s', (_name, input, message) => {
    expect(() => normalizeSourceUrl(input)).toThrow(InvalidSourceUrlError);
    expect(() => normalizeSourceUrl(input)).toThrow(message);
  });

  it('rejects URLs longer than the limit', () => {
    const long = `https://example.com/${'a'.repeat(MAX_URL_LENGTH)}`;
    expect(() => normalizeSourceUrl(long)).toThrow(/longer than/);
  });

  it('rejects URLs that become too long after percent-encoding', () => {
    const almost = `https://example.com/${'я'.repeat(1000)}`; // 1000 chars → 6000 encoded
    expect(almost.length).toBeLessThan(MAX_URL_LENGTH);
    expect(() => normalizeSourceUrl(almost)).toThrow(/longer than/);
  });

  it('accepts a URL exactly at the limit', () => {
    const base = 'https://example.com/';
    const url = base + 'a'.repeat(MAX_URL_LENGTH - base.length);
    expect(normalizeSourceUrl(url)).toHaveLength(MAX_URL_LENGTH);
  });
});
