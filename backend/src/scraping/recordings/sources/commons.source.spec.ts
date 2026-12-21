import {
  expectRecordingContract,
  fixtureHttp,
  tchaikovsky,
  type Route,
} from '../../../../test/helpers/source-contract.js';
import type { PainterRef } from '../../scraped.js';
import { CommonsSource, toRecording } from './commons.source.js';

const ROUTES: Route[] = [
  [/Pyotr\+Ilyich\+Tchaikovsky&prop=categoryinfo/, 'category-tchaikovsky.json'],
  [/Modest\+Petrovich\+Mussorgsky&prop=categoryinfo/, 'category-missing.json'],
  [/by\+Modest\+Mussorgsky&prop=categoryinfo/, 'category-mussorgsky.json'],
  [/wbgetentities.*Q132682/, 'entity-mussorgsky.json'],
  [/list=categorymembers.*Tchaikovsky/, 'members-tchaikovsky.json'],
  [/prop=videoinfo/, 'files-tchaikovsky.json'],
];

const mussorgsky: PainterRef = {
  ...tchaikovsky,
  slug: 'modest-mussorgsky',
  wikidataId: 'Q132682',
  names: { en: 'Modest Petrovich Mussorgsky' },
};

describe('CommonsSource', () => {
  it('maps a page of the composer’s audio category: free files only, as mp3', async () => {
    const source = new CommonsSource(fixtureHttp('commons', ROUTES));
    const page = await source.recordingsBy(tchaikovsky);
    expectRecordingContract(source, page);
    // In category order: Commons sorts these files under the work, not the composer.
    expect(page.items.map((i) => i.titles.en)).toEqual([
      "Symphony No. 6 In B Minor, Op. 74, 'Pathetique' - I. Adagio, Allegro Non Troppo",
      "Theme from Symphony No. 6 In B Minor, Op. 74, 'Pathetique' - I. Adagio, Allegro Non Troppo",
      "Symphony No. 6 in B minor, Op. 74, 'Pathetique' - II. Allegro con gracia",
      "Symphony No. 6 in B minor, Op. 74, 'Pathetique' - III. Allegro molto vivace",
      "Symphony No. 6 in B minor, Op. 74, 'Pathetique' - IV. Finale Adagio lamentoso",
      'Beecham cajkovskij quarta sinfonia intro primo movimento"',
      'Caruso - Tchaikovsky Pimpinella (1913)',
      'Dante',
      'Finale Tchaikovsky Symphony No 4',
      'Gramophone-da114-7-32006',
      'Humoresque 1955 performance',
      'NYCP Tchaikovsky Andante cantabile',
    ]);
    const dante = page.items.find((i) => i.titles.en === 'Dante')!;
    expect(dante).toMatchObject({
      record: {
        source: 'commons',
        externalId: 'Dante.ogg',
        url: 'https://commons.wikimedia.org/wiki/File:Dante.ogg',
      },
      audio: {
        url: expect.stringMatching(/\/transcoded\/.*\/Dante\.ogg\.mp3$/),
        license: 'pd',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:Dante.ogg',
      },
    });
    expect(page.items[1]!.audio.license).toBe('cc0');
    expect(page.next).toMatch(
      /^Category:Audio files of music by Pyotr Ilyich Tchaikovsky\|file\|/,
    );
  });

  it('continues from the cursor without looking the category up again', async () => {
    const http = fixtureHttp('commons', ROUTES);
    const source = new CommonsSource(http);
    await source.recordingsBy(
      tchaikovsky,
      'Category:Audio files of music by Pyotr Ilyich Tchaikovsky|file|abc|1',
    );
    expect(http.calls.some((c) => c.includes('categoryinfo'))).toBe(false);
    expect(http.calls[0]).toContain('cmcontinue=file%7Cabc%7C1');
  });

  it('finds the category by the Commons category on Wikidata when the name has none', async () => {
    const http = fixtureHttp('commons', [
      ...ROUTES.slice(0, 4),
      [/list=categorymembers/, 'members-tchaikovsky.json'],
      [/prop=videoinfo/, 'files-tchaikovsky.json'],
    ]);
    await new CommonsSource(http).recordingsBy(mussorgsky);
    expect(http.calls.at(-2)).toContain(
      'cmtitle=Category%3AAudio+files+of+music+by+Modest+Mussorgsky',
    );
  });

  it('gives nothing for a composer without an audio category', async () => {
    const http = fixtureHttp('commons', [
      [/prop=categoryinfo/, 'category-missing.json'],
    ]);
    const page = await new CommonsSource(http).recordingsBy({
      ...mussorgsky,
      wikidataId: null,
    });
    expect(page).toEqual({ items: [] });
  });

  it('keeps an mp3 original, and drops MIDI, video, short and unfree files', () => {
    const info = {
      url: 'https://upload.wikimedia.org/a.mp3',
      descriptionurl: 'https://commons.wikimedia.org/wiki/File:A.mp3',
      mime: 'audio/mpeg',
      duration: 120,
      extmetadata: { License: { value: 'cc0' } },
    };
    expect(toRecording('File:A.mp3', info, tchaikovsky)?.audio.url).toBe(
      'https://upload.wikimedia.org/a.mp3',
    );
    for (const odd of [
      { mime: 'audio/midi' },
      { mime: 'video/webm' },
      { duration: 12 },
      { extmetadata: { License: { value: 'cc-by-4.0' } } },
      { mime: 'application/ogg' }, // no mp3 transcode
    ])
      expect(toRecording('File:A', { ...info, ...odd }, tchaikovsky)).toBe(
        undefined,
      );
  });
});
