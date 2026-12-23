import { runEnrichCommand, type EnrichDeps } from './enrich-command.js';

function deps() {
  const lines: string[] = [];
  const prompt = vi.fn((kind: string) => `enrich a ${kind}`);
  return {
    lines,
    promptMock: prompt,
    status: vi.fn().mockResolvedValue({ artists: { toDo: 3 } }),
    prompt,
    unskip: vi.fn().mockResolvedValue(2),
    out: (text: string) => lines.push(text),
  } satisfies EnrichDeps & Record<string, unknown>;
}

describe('enrich commands', () => {
  it('prints the status as JSON', async () => {
    const d = deps();
    await expect(runEnrichCommand('enrich:status', [], d)).resolves.toBe(0);
    expect(JSON.parse(d.lines[0]!)).toEqual({ artists: { toDo: 3 } });
  });

  it('prints the prompt of a kind, and offers skipped ones again', async () => {
    const d = deps();
    await runEnrichCommand('enrich:prompt', ['painting'], d);
    await runEnrichCommand('enrich:unskip', ['artist'], d);
    expect(d.lines).toEqual([
      'enrich a painting',
      '2 artists will be offered again.',
    ]);
  });

  it('refuses an unknown kind', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const d = deps();
    await expect(runEnrichCommand('enrich:prompt', ['opera'], d)).resolves.toBe(
      2,
    );
    expect(error).toHaveBeenCalled();
    expect(d.promptMock).not.toHaveBeenCalled();
  });
});
