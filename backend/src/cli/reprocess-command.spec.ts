import { REPROCESS_USAGE, runReprocessCommand } from './reprocess-command.js';

describe('images:reprocess', () => {
  const run = async (argv: string[]) => {
    const out: string[] = [];
    const err: string[] = [];
    const reprocessWiderThan = vi
      .fn()
      .mockResolvedValue({ found: 5, queued: 4 });
    const code = await runReprocessCommand(argv, {
      reprocessWiderThan,
      out: (l) => out.push(l),
      err: (l) => err.push(l),
    });
    return { code, out, err, reprocessWiderThan };
  };

  it('queues the images wider than the width given', async () => {
    const { code, out, reprocessWiderThan } = await run(['--wider-than', '800']);
    expect(code).toBe(0);
    expect(reprocessWiderThan).toHaveBeenCalledWith(800);
    expect(out).toEqual([
      '5 image(s) to reprocess: 4 queued, 1 already in the queue',
    ]);
  });

  it('queues them all by default', async () => {
    const { reprocessWiderThan } = await run([]);
    expect(reprocessWiderThan).toHaveBeenCalledWith(0);
  });

  it('shows help', async () => {
    const { code, out, reprocessWiderThan } = await run(['--help']);
    expect(code).toBe(0);
    expect(out).toEqual([REPROCESS_USAGE]);
    expect(reprocessWiderThan).not.toHaveBeenCalled();
  });

  it('rejects a bad width or an unknown option', async () => {
    for (const argv of [['--wider-than', 'wide'], ['--bogus']]) {
      const { code, err, reprocessWiderThan } = await run(argv);
      expect(code).toBe(2);
      expect(err[0]).toContain(REPROCESS_USAGE);
      expect(reprocessWiderThan).not.toHaveBeenCalled();
    }
  });
});
