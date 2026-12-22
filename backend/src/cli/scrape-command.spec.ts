import type { RankedPainter } from '../scraping/painters/painter-ranking.js';
import {
  COMPOSERS_COMMAND,
  runScrapePainters,
  runScrapePaintings,
  runScrapeLiterature,
  runScrapeRecordings,
} from './scrape-command.js';

function deps() {
  const lines: string[] = [];
  return {
    lines,
    queuePaintings: vi.fn().mockResolvedValue(4),
    waitForIdle: vi.fn(
      async (onProgress: (c: Record<string, number>) => void) => {
        onProgress({
          waiting: 0,
          delayed: 0,
          active: 0,
          completed: 4,
          failed: 0,
        });
      },
    ),
    out: (l: string) => lines.push(l),
    err: (l: string) => lines.push(l),
  };
}

describe('scrape:paintings', () => {
  it('queues with the given sources, painters and limit, then waits', async () => {
    const d = deps();
    const code = await runScrapePaintings(
      [
        '-s',
        'met',
        '-s',
        'artic',
        '-p',
        'Q5582',
        '-n',
        '5',
        '--force',
        '--wait',
      ],
      d,
    );
    expect(code).toBe(0);
    expect(d.queuePaintings).toHaveBeenCalledWith({
      sources: ['met', 'artic'],
      painters: ['Q5582'],
      perPainter: 5,
      force: true,
    });
    expect(d.waitForIdle).toHaveBeenCalled();
    expect(d.lines[0]).toBe('4 job(s) queued (one per painter and source)');
    expect(d.lines[1]).toContain('done 4');
  });

  it('defaults to 30 per painter, every source and painter', async () => {
    const d = deps();
    await runScrapePaintings([], d);
    expect(d.queuePaintings).toHaveBeenCalledWith({
      sources: undefined,
      painters: [],
      perPainter: 30,
      force: undefined,
    });
    expect(d.waitForIdle).not.toHaveBeenCalled();
  });

  it.each([
    [['-n', '0'], /positive whole number/],
    [['-p', 'van-gogh'], /Not a Wikidata id: van-gogh/],
    [['--nope'], /Unknown option/],
  ])('rejects %j', async (argv, message) => {
    const d = deps();
    expect(await runScrapePaintings(argv, d)).toBe(2);
    expect(d.lines.join('\n')).toMatch(message);
    expect(d.queuePaintings).not.toHaveBeenCalled();
  });

  it('reports a failure (an unknown source) with exit code 1', async () => {
    const d = deps();
    d.queuePaintings.mockRejectedValue(new Error('Unknown source(s): x'));
    expect(await runScrapePaintings(['-s', 'x'], d)).toBe(1);
    expect(d.lines).toContain('Unknown source(s): x');
  });

  it('prints its help', async () => {
    const d = deps();
    expect(await runScrapePaintings(['-h'], d)).toBe(0);
    expect(d.lines[0]).toContain('Usage: cli scrape:paintings');
  });
});

const painter = (rank: number): RankedPainter => ({
  qid: `Q${rank}`,
  name: `P${rank}`,
  sitelinks: 100 - rank,
  works: 10,
  region: 'western-europe',
  rank,
  reason: 'global',
});

function painterDeps(list = [painter(1), painter(2), painter(3)]) {
  const lines: string[] = [];
  return {
    lines,
    rank: vi.fn().mockResolvedValue(list),
    readList: vi.fn().mockResolvedValue(list),
    writeList: vi.fn().mockResolvedValue(undefined),
    summarize: vi.fn().mockReturnValue(['summary']),
    queuePainters: vi.fn().mockResolvedValue(1),
    waitForIdle: vi.fn().mockResolvedValue(undefined),
    out: (l: string) => lines.push(l),
    err: (l: string) => lines.push(l),
  };
}

describe('scrape:recordings', () => {
  it('queues 20 per composer by default, from the sources given', async () => {
    const d = { ...deps(), queueRecordings: vi.fn().mockResolvedValue(1) };
    expect(
      await runScrapeRecordings(
        ['-c', 'Q7315', '-s', 'commons', '-s', 'archive', '--wait'],
        d,
      ),
    ).toBe(0);
    expect(d.queueRecordings).toHaveBeenCalledWith({
      sources: ['commons', 'archive'],
      composers: ['Q7315'],
      perComposer: 20,
      force: undefined,
    });
    expect(d.lines[0]).toBe(
      '1 job(s) queued (one per composer; the next source follows)',
    );
    expect(d.waitForIdle).toHaveBeenCalled();
  });

  it('refuses a bad limit or id', async () => {
    const d = { ...deps(), queueRecordings: vi.fn() };
    expect(await runScrapeRecordings(['--per-composer', '0'], d)).toBe(2);
    expect(await runScrapeRecordings(['-c', 'Tchaikovsky'], d)).toBe(2);
    expect(d.queueRecordings).not.toHaveBeenCalled();
  });
});

describe('scrape:composers', () => {
  it('ranks 100 composers by default and names their file', async () => {
    const d = painterDeps();
    expect(await runScrapePainters([], d, COMPOSERS_COMMAND)).toBe(0);
    expect(d.rank).toHaveBeenCalledWith(100, expect.any(Function));
    expect(d.lines).toContain('List saved to data/composers.json');
  });

  it('reads data/composers.json with --from-file, and shows its help', async () => {
    const d = painterDeps();
    await runScrapePainters(['--from-file', '--dry-run'], d, COMPOSERS_COMMAND);
    expect(d.lines[0]).toMatch(/composers read from data\/composers\.json$/);
    const help = painterDeps();
    await runScrapePainters(['-h'], help, COMPOSERS_COMMAND);
    expect(help.lines[0]).toContain('cli scrape:composers');
  });
});

describe('scrape:painters', () => {
  it('ranks, saves the list, prints the summary and queues it', async () => {
    const d = painterDeps();
    expect(await runScrapePainters(['-n', '3', '--wait'], d)).toBe(0);
    expect(d.rank).toHaveBeenCalledWith(3, expect.any(Function));
    expect(d.writeList).toHaveBeenCalledWith([
      painter(1),
      painter(2),
      painter(3),
    ]);
    expect(d.queuePainters).toHaveBeenCalledWith(expect.any(Array), false);
    expect(d.waitForIdle).toHaveBeenCalled();
    expect(d.lines).toContain('summary');
  });

  it('reads the saved list with --from-file, cut to --limit', async () => {
    const d = painterDeps();
    expect(
      await runScrapePainters(['--from-file', '-n', '2', '--force'], d),
    ).toBe(0);
    expect(d.rank).not.toHaveBeenCalled();
    expect(d.writeList).not.toHaveBeenCalled();
    expect(d.queuePainters).toHaveBeenCalledWith(
      [painter(1), painter(2)],
      true,
    );
  });

  it('queues nothing on --dry-run', async () => {
    const d = painterDeps();
    expect(await runScrapePainters(['--dry-run'], d)).toBe(0);
    expect(d.writeList).toHaveBeenCalled();
    expect(d.queuePainters).not.toHaveBeenCalled();
  });

  it('rejects a bad limit', async () => {
    const d = painterDeps();
    expect(await runScrapePainters(['-n', '0'], d)).toBe(2);
    expect(await runScrapePainters(['--nope'], d)).toBe(2);
    expect(d.rank).not.toHaveBeenCalled();
  });

  it('reports a failure', async () => {
    const d = painterDeps();
    d.rank.mockRejectedValue(new Error('SPARQL timeout'));
    expect(await runScrapePainters([], d)).toBe(1);
    expect(d.lines).toContain('SPARQL timeout');
  });
});

describe('scrape:literature', () => {
  it('queues the given writers with 30 books each by default, then waits', async () => {
    const d = { ...deps(), queueLiterature: vi.fn().mockResolvedValue(2) };
    expect(
      await runScrapeLiterature(['-a', 'Q7243', '-a', 'Q5686', '-w'], d),
    ).toBe(0);
    expect(d.queueLiterature).toHaveBeenCalledWith({
      sources: undefined,
      writers: ['Q7243', 'Q5686'],
      perWriter: 30,
      force: undefined,
    });
    expect(d.lines[0]).toBe(
      '2 job(s) queued (one per writer; the next source follows)',
    );
    expect(d.waitForIdle).toHaveBeenCalled();
  });
});
