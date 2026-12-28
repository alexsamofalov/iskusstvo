import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { likes, users } from '../../src/db/schema/index.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedLiterature } from '../helpers/literature.js';
import { seedMusic } from '../helpers/music.js';
import { getDb, resetState } from '../helpers/services.js';

interface GqlResult<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
}

/** What members keep: likes, favorites (and, below, collections and reading places). */
describe('Members (GraphQL, real services)', () => {
  let app: INestApplication<App>;
  let catalog: Awaited<ReturnType<typeof seedCatalog>>;
  let literature: Awaited<ReturnType<typeof seedLiterature>>;
  let music: Awaited<ReturnType<typeof seedMusic>>;
  let anna: string;
  let boris: string;

  const gql = async <T>(
    query: string,
    variables: Record<string, unknown> = {},
    cookie = '',
  ) =>
    (
      await request(app.getHttpServer())
        .post('/graphql')
        .set('Cookie', cookie)
        .send({ query, variables })
    ).body as GqlResult<T>;

  const signUp = async (name: string) => {
    const res = await request(app.getHttpServer())
      .post('/auth/sign-up')
      .send({ name, email: `${name}@example.com`, password: 'password1' })
      .expect(201);
    const set = res.headers['set-cookie'] as unknown as string[];
    return set.map((c) => c.split(';')[0]).join('; ');
  };

  beforeAll(async () => {
    app = (
      await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(MailTransport)
        .useValue(new InMemoryMailTransport())
        .compile()
    ).createNestApplication();
    await app.init();
    await resetState(app);
    catalog = await seedCatalog(getDb(app));
    literature = await seedLiterature(getDb(app), catalog);
    music = await seedMusic(getDb(app), catalog);
    anna = await signUp('anna');
    boris = await signUp('boris');
  });

  afterAll(async () => {
    await app?.close();
  });

  const pearl = () => ({ kind: 'PAINTING', id: catalog.paintings.pearl.id });
  const wave = () => ({ kind: 'PAINTING', id: catalog.paintings.wave.id });
  const vermeer = () => ({ kind: 'ARTIST', id: catalog.artists.vermeer.id });

  const STATES = /* GraphQL */ `
    query ($items: [WorkRefInput!]!) {
      workStates(items: $items) {
        kind
        id
        likes
        liked
        favorited
      }
    }
  `;
  const mark = (name: string) => /* GraphQL */ `
    mutation ($item: WorkRefInput!) {
      ${name}(item: $item) { kind id likes liked favorited }
    }
  `;
  const SAVED = /* GraphQL */ `
    query ($kind: WorkKind, $first: Int, $after: String) {
      me {
        favorites(kind: $kind, first: $first, after: $after) {
          edges {
            cursor
            node {
              kind
              id
              item {
                __typename
                ... on Painting {
                  name
                }
                ... on Artist {
                  name
                }
                ... on Poem {
                  title
                }
                ... on Novel {
                  title
                }
                ... on MusicTrack {
                  title
                }
              }
            }
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
        likes {
          edges {
            node {
              id
            }
          }
        }
      }
    }
  `;

  describe('likes and favorites', () => {
    it('counts likes for everyone, and marks them for who made them', async () => {
      const liked = await gql<{ like: unknown }>(
        mark('like'),
        { item: pearl() },
        anna,
      );
      expect(liked.data!.like).toEqual({
        ...pearl(),
        likes: 1,
        liked: true,
        favorited: false,
      });
      // Twice is once.
      await gql(mark('like'), { item: pearl() }, anna);
      await gql(mark('like'), { item: pearl() }, boris);

      const guest = await gql<{ workStates: unknown[] }>(STATES, {
        items: [pearl(), wave()],
      });
      expect(guest.data!.workStates).toEqual([
        { ...pearl(), likes: 2, liked: false, favorited: false },
        { ...wave(), likes: 0, liked: false, favorited: false },
      ]);

      const unliked = await gql<{ unlike: { likes: number; liked: boolean } }>(
        mark('unlike'),
        { item: pearl() },
        boris,
      );
      expect(unliked.data!.unlike).toMatchObject({ likes: 1, liked: false });
      // Taking back what isn't there changes nothing.
      await gql(mark('unlike'), { item: pearl() }, boris);
      const states = await gql<{ workStates: { liked: boolean }[] }>(
        STATES,
        { items: [pearl()] },
        anna,
      );
      expect(states.data!.workStates[0]).toMatchObject({
        likes: 1,
        liked: true,
      });
    });

    it('refuses a guest, and an item that does not exist', async () => {
      const guest = await gql(mark('like'), { item: pearl() });
      expect(guest.errors?.[0]?.extensions?.code).toBe('UNAUTHENTICATED');
      const missing = await gql(
        mark('favorite'),
        { item: { kind: 'POEM', id: catalog.paintings.pearl.id } },
        anna,
      );
      expect(missing.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
      const many = await gql(STATES, {
        items: Array.from({ length: 201 }, () => pearl()),
      });
      expect(many.errors?.[0]?.message).toMatch(/At most 200/);
    });

    it('lists favorites newest first, by kind, a page at a time', async () => {
      const poem = { kind: 'POEM', id: literature.poems.wavePoem.id };
      for (const item of [pearl(), vermeer(), poem, wave()])
        await gql(mark('favorite'), { item }, boris);

      type Saved = {
        me: {
          favorites: {
            edges: {
              cursor: string;
              node: { id: string; item: Record<string, string> };
            }[];
            pageInfo: { hasNextPage: boolean; endCursor: string };
          };
          likes: { edges: unknown[] };
        };
      };
      const all = await gql<Saved>(SAVED, {}, boris);
      expect(all.data!.me.favorites.edges.map((e) => e.node.item)).toEqual([
        { __typename: 'Painting', name: 'The Great Wave off Kanagawa' },
        { __typename: 'Poem', title: 'The Wave' },
        { __typename: 'Artist', name: 'Johannes Vermeer' },
        { __typename: 'Painting', name: 'Girl with a Pearl Earring' },
      ]);
      expect(all.data!.me.likes.edges).toEqual([]);

      const page1 = await gql<Saved>(SAVED, { first: 3 }, boris);
      expect(page1.data!.me.favorites.pageInfo.hasNextPage).toBe(true);
      const page2 = await gql<Saved>(
        SAVED,
        { first: 3, after: page1.data!.me.favorites.pageInfo.endCursor },
        boris,
      );
      expect(page2.data!.me.favorites.edges.map((e) => e.node.id)).toEqual([
        catalog.paintings.pearl.id,
      ]);
      expect(page2.data!.me.favorites.pageInfo.hasNextPage).toBe(false);

      const artists = await gql<Saved>(SAVED, { kind: 'ARTIST' }, boris);
      expect(artists.data!.me.favorites.edges.map((e) => e.node.id)).toEqual([
        catalog.artists.vermeer.id,
      ]);
      // Anna saved nothing: lists are your own.
      const annas = await gql<Saved>(SAVED, {}, anna);
      expect(annas.data!.me.favorites.edges).toEqual([]);

      const bad = await gql(SAVED, { after: 'nonsense' }, boris);
      expect(bad.errors?.[0]?.message).toBe('Invalid cursor');
    });

    it('likes a track and a novel too', async () => {
      const track = { kind: 'TRACK', id: music.tracks.waltz.id };
      const novel = { kind: 'NOVEL', id: literature.novels.warAndPeace.id };
      for (const item of [track, novel])
        await gql(mark('like'), { item }, boris);
      const res = await gql<{
        me: { likes: { edges: { node: { id: string } }[] } };
      }>(SAVED, {}, boris);
      expect(res.data!.me.likes.edges.map((e) => e.node.id)).toEqual([
        novel.id,
        track.id,
      ]);
    });

    it('forgets a member’s marks with the member', async () => {
      const [row] = await getDb(app)
        .delete(users)
        .where(eq(users.email, 'anna@example.com'))
        .returning({ id: users.id });
      expect(
        await getDb(app).select().from(likes).where(eq(likes.userId, row!.id)),
      ).toEqual([]);
      // Boris's stay.
      expect(await getDb(app).select().from(likes)).toHaveLength(2);
      anna = await signUp('anna');
    });
  });
});
