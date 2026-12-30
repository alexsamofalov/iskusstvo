import { runAttachCommand, type AttachCommandDeps } from './attach-command.js';

function setup(attach: AttachCommandDeps['attach'] = vi.fn()) {
  const out: string[] = [];
  const err: string[] = [];
  const deps = {
    attach: vi.fn(attach),
    out: (l: string) => out.push(l),
    err: (l: string) => err.push(l),
  };
  return { deps, out, err };
}
const image = { id: 'img-1', status: 'pending' };

describe('images:attach', () => {
  it('attaches an image to an album, with its license and credit', async () => {
    const { deps, out } = setup(async () => ({ created: true, image }));
    const code = await runAttachCommand(
      [
        'album',
        'swan-lake',
        'https://example.com/a.jpg',
        '--license',
        'pd',
        '--credit',
        'Musopen',
      ],
      deps,
    );
    expect(code).toBe(0);
    expect(deps.attach).toHaveBeenCalledWith(
      'album',
      'swan-lake',
      'https://example.com/a.jpg',
      { license: 'pd', credit: 'Musopen' },
    );
    expect(out[0]).toContain('img-1  new, queued  → album swan-lake');
  });

  it('attaches without rights when no license is given', async () => {
    const { deps } = setup(async () => ({ created: false, image }));
    expect(
      await runAttachCommand(
        ['artist', 'pyotr-tchaikovsky', 'https://example.com/p.jpg'],
        deps,
      ),
    ).toBe(0);
    expect(deps.attach).toHaveBeenCalledWith(
      'artist',
      'pyotr-tchaikovsky',
      'https://example.com/p.jpg',
      undefined,
    );
  });

  it.each([
    [['album', 'x'], 'Give a target, a slug and a URL'],
    [['opera', 'x', 'https://e.com/a.jpg'], 'Unknown target "opera"'],
    [
      ['track', 'x', 'https://e.com/a.jpg', '--license', 'by'],
      'Unknown license',
    ],
    [
      ['track', 'x', 'https://e.com/a.jpg', '--credit', 'Me'],
      'needs a license',
    ],
  ])('refuses %j', async (argv, message) => {
    const { deps, err } = setup();
    expect(await runAttachCommand(argv, deps)).toBe(2);
    expect(err[0]).toContain(message);
    expect(deps.attach).not.toHaveBeenCalled();
  });

  it('reports a failure', async () => {
    const { deps, err } = setup(async () => {
      throw new Error('No album with the slug "x"');
    });
    expect(
      await runAttachCommand(['album', 'x', 'https://e.com/a.jpg'], deps),
    ).toBe(1);
    expect(err[0]).toBe('failed  No album with the slug "x"');
  });
});
