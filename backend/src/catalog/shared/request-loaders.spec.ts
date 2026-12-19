import { batch, keyed, RequestLoaders } from './request-loaders.js';

class TestLoaders extends RequestLoaders<{
  locale: string;
  styles: ReturnType<typeof batch<string[]>>;
}> {
  readonly load = vi.fn(
    async (ids: readonly string[]) =>
      new Map(
        ids.filter((id) => id !== 'missing').map((id) => [id, [`s-${id}`]]),
      ),
  );

  protected create(locale: string) {
    return { locale, styles: batch<string[]>((ids) => this.load(ids), []) };
  }
}

describe('request loaders', () => {
  it('batches the loads of one tick into one repository call', async () => {
    const loaders = new TestLoaders();
    const set = loaders.for({}, 'en');
    const [a, b] = await Promise.all([
      set.styles.load('a'),
      set.styles.load('b'),
    ]);
    expect(loaders.load).toHaveBeenCalledTimes(1);
    expect(loaders.load).toHaveBeenCalledWith(['a', 'b']);
    expect(a).toEqual(['s-a']);
    expect(b).toEqual(['s-b']);
  });

  it('fills keys the repository did not return', async () => {
    const set = new TestLoaders().for({}, 'en');
    expect(await set.styles.load('missing')).toEqual([]);
  });

  it('keeps one set per request and per locale', () => {
    const loaders = new TestLoaders();
    const request1 = {};
    expect(loaders.for(request1, 'en')).toBe(loaders.for(request1, 'en'));
    expect(loaders.for(request1, 'ru')).not.toBe(loaders.for(request1, 'en'));
    expect(loaders.for({}, 'en')).not.toBe(loaders.for(request1, 'en'));
    expect(loaders.for(request1, 'ru').locale).toBe('ru');
  });

  it('keyed() makes one value per key', () => {
    const make = vi.fn((key: string) => ({ key }));
    const byKey = keyed(make);
    expect(byKey('a')).toBe(byKey('a'));
    expect(byKey('b')).not.toBe(byKey('a'));
    expect(make).toHaveBeenCalledTimes(2);
  });
});
