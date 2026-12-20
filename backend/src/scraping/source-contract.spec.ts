import {
  expectContract,
  fixtureHttp,
  vanGogh,
  type Route,
} from '../../test/helpers/source-contract.js';
import type { PaintingSource } from './painting-source.js';
import type { SourcePage } from './scraped.js';
import type { SourceHttp } from './source-http.js';

/**
 * Every source against its recorded responses: the shared contract on every page, then the
 * source's own expectations. A new source adds one case.
 */
interface SourceCase {
  name: string;
  make: (http: SourceHttp) => PaintingSource;
  routes: Route[];
  /** How many pages to follow (each through `next`). */
  pages: number;
  check: (pages: SourcePage[]) => void;
}

/** A tiny source over a made-up API: exercises the harness itself. */
class FakeSource implements PaintingSource {
  readonly id = 'fake';
  readonly authoritative = false;
  constructor(private readonly http: SourceHttp) {}
  async paintingsBy(_painter: unknown, cursor = '0'): Promise<SourcePage> {
    const res = await this.http.json<{
      items: { id: string; title: string; license: string }[];
      next?: string;
    }>(`https://fake.example.org/paintings?page=${cursor}`);
    return {
      items: res.items.map((i) => ({
        record: { source: 'fake', externalId: i.id },
        titles: { en: i.title },
        ...(i.license === 'cc0'
          ? {
              image: {
                url: `https://fake.example.org/${i.id}.jpg`,
                license: 'cc0' as const,
              },
            }
          : {}),
      })),
      next: res.next,
    };
  }
}

const CASES: SourceCase[] = [
  {
    name: 'fake',
    make: (http) => new FakeSource(http),
    routes: [
      [/page=0$/, 'page-0.json'],
      [/page=1$/, 'page-1.json'],
    ],
    pages: 2,
    check: ([first, second]) => {
      expect(first!.items.map((i) => i.titles.en)).toEqual([
        'Sunflowers',
        'Irises',
      ]);
      expect(first!.items[1]!.image).toBeUndefined();
      expect(second!.next).toBeUndefined();
    },
  },
];

describe.each(CASES)('$name source (recorded responses)', (c) => {
  it('meets the contract on every page and maps its records', async () => {
    const http = fixtureHttp(c.name, c.routes);
    const source = c.make(http);
    const pages: SourcePage[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < c.pages; i++) {
      const page = await source.paintingsBy(vanGogh, cursor);
      expectContract(source, page);
      pages.push(page);
      cursor = page.next;
      if (!cursor) break;
    }
    c.check(pages);
  });
});
