import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../../db/db.module.js';
import type { ImagesService } from '../../images/images.service.js';
import type { SourceHttp } from '../source-http.js';
import type {
  CommonsFile,
  WikidataClient,
} from '../wikidata/wikidata.client.js';
import { choosePicture, PicturesService } from './pictures.service.js';

const file = (name: string, license: string): CommonsFile => ({
  title: `File:${name}`,
  url: `https://upload.wikimedia.org/${name}`,
  pageUrl: `https://commons.wikimedia.org/wiki/File:${name}`,
  license,
});

function service(deps: {
  sparql?: WikidataClient['sparql'];
  json?: SourceHttp['json'];
}) {
  return new PicturesService(
    {} as Database,
    { sparql: deps.sparql ?? vi.fn() } as unknown as WikidataClient,
    { json: deps.json ?? vi.fn() } as unknown as SourceHttp,
    {} as ImagesService,
  );
}

describe('choosePicture', () => {
  const files = new Map([
    ['Own.jpg', file('Own.jpg', 'cc-by-sa-4.0')],
    ['Edition.jpg', file('Edition.jpg', 'pd')],
    ['Article.jpg', file('Article.jpg', 'cc0')],
  ]);

  it('takes the first free file, its own before the article’s', () => {
    expect(
      choosePicture({ files: ['Own.jpg', 'Edition.jpg'] }, 'Article.jpg', files)
        ?.url,
    ).toBe('https://upload.wikimedia.org/Edition.jpg');
    expect(
      choosePicture({ files: ['Own.jpg'] }, 'Article.jpg', files)?.license,
    ).toBe('cc0');
  });

  it('finds none when nothing is free or known', () => {
    expect(choosePicture({ files: ['Own.jpg'] }, undefined, files)).toBe(
      undefined,
    );
    expect(choosePicture({ files: ['Gone.jpg'] }, 'Gone.jpg', files)).toBe(
      undefined,
    );
  });
});

describe('PicturesService lookups', () => {
  it('reads the files of a work and its editions, and its English article', async () => {
    const sparql = vi.fn().mockResolvedValue([
      {
        w: 'Q161531',
        own: 'http://commons.wikimedia.org/wiki/Special:FilePath/War_%26_Peace.jpg',
        eds: 'http://commons.wikimedia.org/wiki/Special:FilePath/First_edition.jpg|http://commons.wikimedia.org/wiki/Special:FilePath/War_%26_Peace.jpg',
        article: 'War and Peace',
      },
      { w: 'Q1', own: '', eds: '' },
    ]);
    const leads = await service({ sparql }).leads(['Q161531', 'Q1'], true);
    expect(leads.get('Q161531')).toEqual({
      files: ['War & Peace.jpg', 'First edition.jpg'],
      article: 'War and Peace',
    });
    expect(leads.get('Q1')).toEqual({ files: [] });
    expect(sparql.mock.calls[0]![0]).toContain('wdt:P629');
    await service({ sparql }).leads(['Q7243'], false);
    expect(sparql.mock.calls[1]![0]).not.toContain('wdt:P629');
  });

  it('finds the main image of an article through normalization and redirects', async () => {
    const json = vi.fn().mockResolvedValue({
      query: {
        normalized: [{ from: 'war and peace', to: 'War and peace' }],
        redirects: [{ from: 'War and peace', to: 'War and Peace' }],
        pages: [
          { title: 'War and Peace', pageimage: 'Tolstoy_-_War_and_Peace.jpg' },
          { title: 'Imageless' },
        ],
      },
    });
    const images = await service({ json }).articleImages([
      'war and peace',
      'Imageless',
      'war and peace',
    ]);
    expect([...images]).toEqual([
      ['war and peace', 'Tolstoy - War and Peace.jpg'],
    ]);
    expect(json).toHaveBeenCalledTimes(1);
    const params = new URL(json.mock.calls[0]![0] as string).searchParams;
    expect(params.get('titles')).toBe('war and peace|Imageless');
  });

  it('asks nothing without articles', async () => {
    const json = vi.fn();
    expect((await service({ json }).articleImages([])).size).toBe(0);
    expect(json).not.toHaveBeenCalled();
  });
});
