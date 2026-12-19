import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedLiterature } from '../helpers/literature.js';
import { seedMusic } from '../helpers/music.js';
import { getDb, resetState } from '../helpers/services.js';

interface GqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
}

type Slugs = { edges: { node: { slug: string; moods: { slug: string }[] } }[] };

describe('Moods GraphQL API (real Postgres)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<App>>();
    await app.init();
    await resetState(app);
    const catalog = await seedCatalog(getDb(app));
    await seedMusic(getDb(app), catalog);
    await seedLiterature(getDb(app), catalog);
  });

  afterAll(async () => {
    await app?.close();
  });

  function gql<T>(query: string, variables: Record<string, unknown> = {}) {
    return request(app.getHttpServer())
      .post('/graphql')
      .send({ query, variables })
      .then((res) => res.body as GqlResponse<T>);
  }

  it('lists the moods in the requested locale', async () => {
    const res = await gql<{ moods: { slug: string; name: string }[] }>(
      `{ moods(locale: "ru") { slug name } }`,
    );
    expect(res.data!.moods).toEqual([
      { slug: 'calm', name: 'Спокойствие' },
      { slug: 'dramatic', name: 'Dramatic' }, // no Russian name: English
      { slug: 'joyful', name: 'Joyful' },
    ]);
  });

  it('finds every kind of work with one mood in one request', async () => {
    const node = '{ edges { node { slug moods { slug } } } }';
    const res = await gql<Record<string, Slugs>>(
      `query ($mood: String!) {
        paintings(filter: { mood: $mood }) ${node}
        musicTracks(filter: { mood: $mood }) ${node}
        novels(filter: { mood: $mood }) ${node}
        poems(filter: { mood: $mood }) ${node}
      }`,
      { mood: 'calm' },
    );
    expect(res.errors).toBeUndefined();
    const slugs = (list: Slugs) => list.edges.map((e) => e.node.slug).sort();
    expect(slugs(res.data!.paintings)).toEqual([
      'girl-with-a-pearl-earring',
      'the-great-wave',
    ]);
    expect(slugs(res.data!.musicTracks)).toEqual(['waltz-in-f']);
    expect(slugs(res.data!.novels)).toEqual(['anna-karenina']);
    expect(slugs(res.data!.poems)).toEqual(['folk-poem']);

    const wave = res.data!.paintings.edges.find(
      (e) => e.node.slug === 'the-great-wave',
    )!;
    expect(wave.node.moods.map((m) => m.slug)).toEqual(['calm', 'dramatic']);
  });
});
