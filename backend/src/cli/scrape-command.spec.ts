import { runScrapePaintings } from './scrape-command.js';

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
