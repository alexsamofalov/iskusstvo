import {
  expectRecordingContract,
  fixtureHttp,
  tchaikovsky,
  type Route,
} from '../../../../test/helpers/source-contract.js';
import { ArchiveSource, licenseOf, toRecordings } from './archive.source.js';

const ROUTES: Route[] = [
  [/advancedsearch\.php/, 'search-tchaikovsky.json'],
  [/\/metadata\/([\w-]+)$/, 'metadata-$1.json'],
];

describe('ArchiveSource', () => {
  it('maps the items whose title names the composer, each as an album', async () => {
    const http = fixtureHttp('archive', ROUTES);
    const source = new ArchiveSource(http);
    const page = await source.recordingsBy(tchaikovsky);
    expectRecordingContract(source, page);
    // 15 + 6 tracks; the 100-minute "Best of" is a mix, not a recording.
    expect(page.items).toHaveLength(21);
    expect(page.next).toBe('2');
    const [first, second] = page.items;
    expect(first).toMatchObject({
      record: {
        source: 'archive',
        externalId:
          'geniesduclassique_vol3no06/01 Le Lac Des Cygnes Valse N4.mp3',
        url: 'https://archive.org/details/geniesduclassique_vol3no06',
      },
      audio: {
        url: 'https://archive.org/download/geniesduclassique_vol3no06/01%20Le%20Lac%20Des%20Cygnes%20Valse%20N4.mp3',
        license: 'pd',
      },
      albumPosition: 1,
      album: {
        record: { source: 'archive', externalId: 'geniesduclassique_vol3no06' },
        titles: { en: 'Les génies du classique, volume III no 6: Tchaikovsky' },
        cover: {
          url: 'https://archive.org/download/geniesduclassique_vol3no06/vol3no06-recto.jpg',
          license: 'pd',
        },
      },
    });
    expect(first!.titles.en).toBe('Le Lac Des Cygnes Valse N4');
    expect(second!.albumPosition).toBe(2);
    expect(page.items.at(-1)!.album!.record.externalId).toBe(
      'geniesduclassique_vol3no07',
    );
    const query = decodeURIComponent(http.calls[0]!.replace(/\+/g, ' '));
    expect(query).toContain('title:("Tchaikovsky")');
    expect(query).toContain('-collection:(librivoxaudio OR podcasts');
    expect(query).toContain('sort[]=downloads desc');
  });

  it('asks for the page of the cursor', async () => {
    const http = fixtureHttp('archive', ROUTES);
    await new ArchiveSource(http).recordingsBy(tchaikovsky, '3');
    expect(http.calls[0]).toContain('page=3');
  });

  it('skips items about the composer rather than of their music', async () => {
    const http = fixtureHttp('archive', [
      [/advancedsearch\.php/, 'search-noise.json'],
    ]);
    const page = await new ArchiveSource(http).recordingsBy(tchaikovsky);
    expect(page.items).toEqual([]);
    expect(http.calls).toHaveLength(1); // no metadata asked for
  });

  it('reads the licenses: public domain marks and dedications, CC0', () => {
    expect(licenseOf('http://creativecommons.org/publicdomain/mark/1.0/')).toBe(
      'pd',
    );
    expect(licenseOf('http://creativecommons.org/licenses/publicdomain/')).toBe(
      'pd',
    );
    expect(
      licenseOf('https://creativecommons.org/publicdomain/zero/1.0/'),
    ).toBe('cc0');
    expect(licenseOf('http://creativecommons.org/licenses/by-sa/3.0/')).toBe(
      undefined,
    );
    expect(licenseOf(undefined)).toBe(undefined);
  });

  it('credits the performers, not the composer, and prefers VBR files', () => {
    const items = toRecordings(
      'x',
      {
        metadata: {
          title: 'Tchaikovsky: Swan Lake',
          creator: ['Pyotr Ilyich Tchaikovsky', 'London Symphony Orchestra'],
          date: '1936-05-01',
          licenseurl: 'https://creativecommons.org/publicdomain/zero/1.0/',
        },
        files: [
          { name: 'b.mp3', format: 'VBR MP3', length: '200', track: '2' },
          {
            name: 'a.mp3',
            format: 'VBR MP3',
            length: '3:20',
            track: '1',
            title: 'Scene',
          },
          { name: 'a_64kb.mp3', format: '64Kbps MP3', length: '200' },
          { name: 'short.mp3', format: 'VBR MP3', length: '20' },
        ],
      },
      tchaikovsky,
    );
    expect(items.map((i) => [i.titles.en, i.albumPosition])).toEqual([
      ['Scene', 1],
      ['B', 2],
    ]);
    expect(items[0]).toMatchObject({
      audio: { license: 'cc0', credit: 'London Symphony Orchestra' },
      album: {
        titles: { en: 'Tchaikovsky: Swan Lake' },
        years: { from: 1936, to: 1936 },
      },
    });
    expect(items[0]!.album!.cover).toBeUndefined();
  });
});
