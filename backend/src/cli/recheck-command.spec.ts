import { runRecheckCommand } from './recheck-command.js';

const report = {
  checked: 3,
  kept: 1,
  recredited: [{ album: 'goldberg', from: 'jc-bach', to: 'js-bach' }],
  removed: [{ album: 'sermon', composer: 'weber', tracks: 4 }],
  unreachable: [],
};

describe('recordings:recheck', () => {
  it('reports what it would change, and changes nothing without --apply', async () => {
    const lines: string[] = [];
    const recheck = vi.fn().mockResolvedValue(report);
    expect(
      await runRecheckCommand([], { recheck, out: (l) => lines.push(l) }),
    ).toBe(0);
    expect(recheck).toHaveBeenCalledWith(
      expect.objectContaining({ apply: false }),
    );
    expect(lines).toContain(
      '3 checked: 1 kept, 1 to be credited to a namesake, 1 to be deleted (4 tracks), 0 not answered',
    );
    expect(lines).toContain('  ✗ sermon (weber, 4)');
    expect(lines.at(-1)).toBe('Nothing changed: run again with --apply.');
  });

  it('applies with --apply', async () => {
    const lines: string[] = [];
    const recheck = vi.fn().mockResolvedValue(report);
    await runRecheckCommand(['--apply'], {
      recheck,
      out: (l) => lines.push(l),
    });
    expect(recheck).toHaveBeenCalledWith(
      expect.objectContaining({ apply: true }),
    );
    expect(lines.at(-1)).toBe('  ✗ sermon (weber, 4)');
  });

  it('refuses unknown options', async () => {
    const recheck = vi.fn();
    expect(await runRecheckCommand(['--yes'], { recheck, err: () => {} })).toBe(
      2,
    );
    expect(recheck).not.toHaveBeenCalled();
  });
});
