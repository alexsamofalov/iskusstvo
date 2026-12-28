import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import {
  books,
  collections,
  imageUploads,
  likes,
  novels,
  paintings,
  readingProgress,
  users,
} from '../../src/db/schema/index.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedBooks, seedLiterature } from '../helpers/literature.js';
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

  describe('galleries and playlists', () => {
    const COLLECTION = /* GraphQL */ `
      fragment C on Collection {
        id
        type
        name
        description
        visibility
        mine
        owner {
          name
          avatar
        }
        itemCount
        kindCounts {
          kind
          count
        }
        likes
        liked
        items {
          kind
          id
          position
          item {
            __typename
          }
        }
      }
    `;
    const CREATE = /* GraphQL */ `
      ${COLLECTION}
      mutation ($input: CreateCollectionInput!) {
        createCollection(input: $input) {
          ...C
        }
      }
    `;
    const GET = /* GraphQL */ `
      ${COLLECTION}
      query ($id: ID!) {
        collection(id: $id) {
          ...C
        }
      }
    `;
    const change = (name: string, args: string, vars: string) => /* GraphQL */ `
      ${COLLECTION}
      mutation ($id: ID!${vars}) { ${name}(id: $id${args}) { ...C } }
    `;
    const ADD = change(
      'addToCollection',
      ', item: $item',
      ', $item: WorkRefInput!',
    );
    const REMOVE = change(
      'removeFromCollection',
      ', item: $item',
      ', $item: WorkRefInput!',
    );
    const MOVE = change(
      'moveInCollection',
      ', item: $item, position: $position',
      ', $item: WorkRefInput!, $position: Int!',
    );
    const UPDATE = change(
      'updateCollection',
      ', input: $input',
      ', $input: UpdateCollectionInput!',
    );
    const LIKE = change('likeCollection', '', '');
    const UNLIKE = change('unlikeCollection', '', '');
    const DELETE = /* GraphQL */ `
      mutation ($id: ID!) {
        deleteCollection(id: $id)
      }
    `;
    const MINE = /* GraphQL */ `
      query ($type: CollectionType!, $item: WorkRefInput!) {
        me {
          collections(type: $type) {
            name
            has(item: $item)
          }
        }
      }
    `;

    type C = {
      id: string;
      name: string;
      description: string | null;
      visibility: string;
      mine: boolean;
      likes: number;
      liked: boolean;
      itemCount: number;
      items: {
        kind: string;
        id: string;
        position: number;
        item: { __typename: string };
      }[];
    };
    const track = () => ({ kind: 'TRACK', id: music.tracks.waltz.id });
    const song = () => ({ kind: 'TRACK', id: music.tracks.song.id });
    const poem = () => ({ kind: 'POEM', id: literature.poems.wavePoem.id });
    const order = (c: C) => c.items.map((i) => [i.id, i.position]);

    it('makes a public gallery of mixed works that anyone can open', async () => {
      const made = await gql<{ createCollection: C }>(
        CREATE,
        {
          input: {
            type: 'GALLERY',
            name: '  Quiet   Northern Light ',
            description: '  ',
            visibility: 'PUBLIC',
            items: [pearl(), track(), poem()],
          },
        },
        anna,
      );
      const gallery = made.data!.createCollection;
      expect(gallery).toMatchObject({
        type: 'GALLERY',
        name: 'Quiet Northern Light',
        description: null,
        visibility: 'PUBLIC',
        mine: true,
        owner: { name: 'anna', avatar: null },
        itemCount: 3,
        kindCounts: [
          { kind: 'PAINTING', count: 1 },
          { kind: 'TRACK', count: 1 },
          { kind: 'POEM', count: 1 },
        ],
        likes: 0,
      });
      expect(gallery.items.map((i) => i.item)).toEqual([
        { __typename: 'Painting' },
        { __typename: 'MusicTrack' },
        { __typename: 'Poem' },
      ]);

      // A page at a time, and of the kinds asked.
      const PAGE = /* GraphQL */ `
        query ($id: ID!, $kinds: [WorkKind!], $first: Int, $offset: Int) {
          collection(id: $id) {
            items(kinds: $kinds, first: $first, offset: $offset) {
              kind
              position
            }
          }
        }
      `;
      const page = async (vars: object) =>
        gql<{ collection: { items: { kind: string; position: number }[] } }>(
          PAGE,
          { id: gallery.id, ...vars },
          anna,
        );
      expect(
        (await page({ first: 1, offset: 1 })).data!.collection.items,
      ).toEqual([{ kind: 'TRACK', position: 1 }]);
      expect(
        (await page({ kinds: ['TRACK', 'POEM'], offset: 1 })).data!.collection
          .items,
      ).toEqual([{ kind: 'POEM', position: 2 }]);
      for (const vars of [{ first: 0 }, { first: 501 }, { offset: -1 }])
        expect((await page(vars)).errors?.[0]?.message).toMatch(/from/);

      const guest = await gql<{ collection: C }>(GET, { id: gallery.id });
      expect(guest.data!.collection).toMatchObject({
        mine: false,
        itemCount: 3,
      });

      const liked = await gql<{ likeCollection: C }>(
        LIKE,
        { id: gallery.id },
        boris,
      );
      expect(liked.data!.likeCollection).toMatchObject({
        likes: 1,
        liked: true,
      });
      const unliked = await gql<{ unlikeCollection: C }>(
        UNLIKE,
        { id: gallery.id },
        boris,
      );
      expect(unliked.data!.unlikeCollection).toMatchObject({
        likes: 0,
        liked: false,
      });
      await gql(LIKE, { id: gallery.id }, boris);

      // Private: gone for everyone but its owner, whatever they try.
      await gql(
        UPDATE,
        { id: gallery.id, input: { visibility: 'PRIVATE' } },
        anna,
      );
      for (const cookie of ['', boris]) {
        const res = await gql(GET, { id: gallery.id }, cookie);
        expect(res.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
      }
      for (const [query, vars] of [
        [LIKE, {}],
        [ADD, { item: wave() }],
        [UPDATE, { input: { name: 'Mine now' } }],
        [DELETE, {}],
      ] as const) {
        const res = await gql(query, { id: gallery.id, ...vars }, boris);
        expect(res.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
      }
      expect(
        (await gql<{ collection: C }>(GET, { id: gallery.id }, anna)).data!
          .collection.likes,
      ).toBe(1);

      // Deleting it takes its works and likes with it.
      expect(
        (
          await gql<{ deleteCollection: boolean }>(
            DELETE,
            { id: gallery.id },
            anna,
          )
        ).data,
      ).toEqual({
        deleteCollection: true,
      });
      expect(
        (await gql(GET, { id: gallery.id }, anna)).errors?.[0]?.extensions
          ?.code,
      ).toBe('NOT_FOUND');
      expect(
        await getDb(app)
          .select()
          .from(likes)
          .where(eq(likes.itemId, gallery.id)),
      ).toEqual([]);
      expect(
        (await gql(GET, { id: 'not-an-id' })).errors?.[0]?.extensions?.code,
      ).toBe('NOT_FOUND');
    });

    it('keeps a playlist to music, in an order the owner sets', async () => {
      const made = await gql<{ createCollection: C }>(
        CREATE,
        { input: { type: 'PLAYLIST', name: 'Rain', items: [track()] } },
        anna,
      );
      const list = made.data!.createCollection;
      expect(list.visibility).toBe('PRIVATE');

      const painting = await gql(ADD, { id: list.id, item: pearl() }, anna);
      expect(painting.errors?.[0]?.message).toBe('A playlist holds only music');
      const missing = await gql(
        ADD,
        {
          id: list.id,
          item: { kind: 'TRACK', id: catalog.paintings.pearl.id },
        },
        anna,
      );
      expect(missing.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');

      await gql(ADD, { id: list.id, item: song() }, anna);
      const third = { kind: 'TRACK', id: music.tracks.waveTrack.id };
      let res = await gql<{ addToCollection: C }>(
        ADD,
        { id: list.id, item: third },
        anna,
      );
      // Twice is once.
      res = await gql<{ addToCollection: C }>(
        ADD,
        { id: list.id, item: third },
        anna,
      );
      expect(order(res.data!.addToCollection)).toEqual([
        [track().id, 0],
        [song().id, 1],
        [third.id, 2],
      ]);

      const moved = await gql<{ moveInCollection: C }>(
        MOVE,
        { id: list.id, item: third, position: 0 },
        anna,
      );
      expect(order(moved.data!.moveInCollection)).toEqual([
        [third.id, 0],
        [track().id, 1],
        [song().id, 2],
      ]);
      const end = await gql<{ moveInCollection: C }>(
        MOVE,
        { id: list.id, item: third, position: 99 },
        anna,
      );
      expect(order(end.data!.moveInCollection).map(([id]) => id)).toEqual([
        track().id,
        song().id,
        third.id,
      ]);
      const notIn = await gql(
        MOVE,
        { id: list.id, item: poem(), position: 0 },
        anna,
      );
      expect(notIn.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');

      const removed = await gql<{ removeFromCollection: C }>(
        REMOVE,
        { id: list.id, item: track() },
        anna,
      );
      expect(order(removed.data!.removeFromCollection)).toEqual([
        [song().id, 0],
        [third.id, 1],
      ]);

      const mine = await gql<{ me: { collections: unknown[] } }>(
        MINE,
        { type: 'PLAYLIST', item: song() },
        anna,
      );
      expect(mine.data!.me.collections).toEqual([{ name: 'Rain', has: true }]);
      const none = await gql<{ me: { collections: unknown[] } }>(
        MINE,
        { type: 'PLAYLIST', item: song() },
        boris,
      );
      expect(none.data!.me.collections).toEqual([]);
    });

    it('checks names, kinds and limits', async () => {
      const make = (input: Record<string, unknown>) =>
        gql<{ createCollection: C }>(
          CREATE,
          { input: { type: 'GALLERY', name: 'G', ...input } },
          boris,
        );
      expect((await make({ name: '   ' })).errors?.[0]?.message).toBe(
        'The name must be 1 to 80 characters',
      );
      expect(
        (await make({ name: 'x'.repeat(81) })).errors?.[0]?.message,
      ).toMatch(/1 to 80/);
      expect(
        (await make({ description: 'x'.repeat(1001) })).errors?.[0]?.message,
      ).toMatch(/1000/);
      expect((await make({ items: [vermeer()] })).errors?.[0]?.message).toBe(
        "A gallery can't hold artists",
      );
      expect(
        (await make({ items: Array.from({ length: 501 }, () => pearl()) }))
          .errors?.[0]?.message,
      ).toBe('A collection holds at most 500 works');

      const made = await make({ description: 'Seas' });
      const renamed = await gql<{ updateCollection: C }>(
        UPDATE,
        {
          id: made.data!.createCollection.id,
          input: { name: ' Waves ', description: '' },
        },
        boris,
      );
      expect(renamed.data!.updateCollection).toMatchObject({
        name: 'Waves',
        description: null,
      });

      const [owner] = await getDb(app)
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, 'boris@example.com'));
      await getDb(app)
        .insert(collections)
        .values(
          Array.from({ length: 199 }, (_, i) => ({
            ownerId: owner!.id,
            type: 'playlist' as const,
            name: `P${i}`,
          })),
        );
      expect((await make({})).errors?.[0]?.message).toBe(
        'You can have at most 200 galleries and playlists',
      );
    });
  });

  describe('reading progress', () => {
    const PROGRESS = /* GraphQL */ `
      fragment P on ReadingProgress {
        bookId
        chapter
        at
        progress
        finishedAt
        minutesLeft
        book {
          slug
        }
      }
    `;
    const SAVE = /* GraphQL */ `
      ${PROGRESS}
      mutation ($input: ReadingPlaceInput!) {
        saveReadingPlace(input: $input) {
          ...P
        }
      }
    `;
    const GET = /* GraphQL */ `
      ${PROGRESS}
      query ($bookId: ID!) {
        readingProgress(bookId: $bookId) {
          ...P
        }
      }
    `;
    const READ = /* GraphQL */ `
      ${PROGRESS}
      mutation ($bookId: ID!) {
        markBookRead(bookId: $bookId) {
          ...P
        }
      }
    `;
    const UNREAD = /* GraphQL */ `
      ${PROGRESS}
      mutation ($bookId: ID!) {
        markBookUnread(bookId: $bookId) {
          ...P
        }
      }
    `;
    const LIST = /* GraphQL */ `
      query ($status: ReadingStatus) {
        me {
          reading(status: $status) {
            book {
              slug
            }
            progress
          }
        }
      }
    `;
    type P = {
      chapter: number;
      at: number;
      progress: number;
      finishedAt: string | null;
      minutesLeft: number | null;
    };
    let book: string;
    let other: string;

    beforeAll(async () => {
      const shelf = await seedBooks(getDb(app), catalog, literature);
      book = shelf.books.dutchEpub.id;
      other = shelf.books.collection.id;
      await getDb(app)
        .update(books)
        .set({ readingMinutes: 100 })
        .where(eq(books.id, book));
    });

    const save = (input: Record<string, unknown>, cookie = boris) =>
      gql<{ saveReadingPlace: P }>(
        SAVE,
        { input: { bookId: book, ...input } },
        cookie,
      );
    const slugs = async (status: string) =>
      (
        await gql<{ me: { reading: { book: { slug: string } }[] } }>(
          LIST,
          { status },
          boris,
        )
      ).data!.me.reading.map((r) => r.book.slug);

    it('keeps the place a member read last, on any device', async () => {
      expect((await gql(GET, { bookId: book })).data).toEqual({
        readingProgress: null,
      });
      expect(
        (await save({ chapter: 1, at: 0, progress: 0 }, '')).errors?.[0]
          ?.extensions?.code,
      ).toBe('UNAUTHENTICATED');

      const first = await save({ chapter: 2, at: 0.5, progress: 0.3 });
      expect(first.data!.saveReadingPlace).toMatchObject({
        chapter: 2,
        at: 0.5,
        progress: expect.closeTo(0.3, 5),
        finishedAt: null,
        minutesLeft: 70,
        book: { slug: 'dutch-epub' },
      });
      // A place read earlier (an old tab) doesn't go back over it.
      const stale = await save({
        chapter: 1,
        at: 0.1,
        progress: 0.1,
        readAt: new Date(Date.now() - 60_000).toISOString(),
      });
      expect(stale.data!.saveReadingPlace).toMatchObject({
        chapter: 2,
        at: 0.5,
      });
      // Out of range is brought in; a clock ahead counts as now.
      const later = await save({
        chapter: 3,
        at: 7,
        progress: 0.5,
        readAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
      expect(later.data!.saveReadingPlace).toMatchObject({ chapter: 3, at: 1 });
      const next = await save({ chapter: 4, at: 0, progress: 0.6 });
      expect(next.data!.saveReadingPlace.chapter).toBe(4);

      const annas = await gql<{ readingProgress: null }>(
        GET,
        { bookId: book },
        anna,
      );
      expect(annas.data!.readingProgress).toBeNull();
      expect(await slugs('READING')).toEqual(['dutch-epub']);
    });

    it('marks a book read at its end, and as the member says', async () => {
      const end = await save({ chapter: 9, at: 1, progress: 0.99 });
      expect(end.data!.saveReadingPlace).toMatchObject({ minutesLeft: 0 });
      expect(end.data!.saveReadingPlace.finishedAt).not.toBeNull();
      // Opening it again from the start keeps it read.
      const again = await save({ chapter: 0, at: 0, progress: 0 });
      expect(again.data!.saveReadingPlace.finishedAt).not.toBeNull();
      expect(await slugs('READING')).toEqual([]);
      expect(await slugs('FINISHED')).toEqual(['dutch-epub']);

      const unread = await gql<{ markBookUnread: P }>(
        UNREAD,
        { bookId: book },
        boris,
      );
      expect(unread.data!.markBookUnread.finishedAt).toBeNull();
      expect(await slugs('READING')).toEqual(['dutch-epub']);

      const never = await gql<{ markBookRead: P }>(
        READ,
        { bookId: other },
        boris,
      );
      expect(never.data!.markBookRead).toMatchObject({
        chapter: 0,
        minutesLeft: null,
      });
      expect(await slugs('FINISHED')).toEqual(['tolstoy-and-friends']);
    });

    it('refuses a book that does not exist, and a bad place', async () => {
      const missing = await save({
        bookId: catalog.paintings.pearl.id,
        chapter: 0,
        at: 0,
        progress: 0,
      });
      expect(missing.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
      const nope = await gql(READ, { bookId: 'nope' }, boris);
      expect(nope.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
      const bad = await save({ chapter: -1, at: 0, progress: 0 });
      expect(bad.errors?.[0]?.message).toMatch(/chapter/);
      expect((await gql(GET, { bookId: 'nope' }, boris)).data).toEqual({
        readingProgress: null,
      });
    });

    it('hides a withdrawn book, and its place, until it comes back', async () => {
      await save({ chapter: 1, at: 0, progress: 0.2 });
      const withdraw = (reason: string | null) =>
        getDb(app)
          .update(books)
          .set({ withdrawnReason: reason })
          .where(eq(books.id, book));
      await withdraw('A contents page only');
      try {
        expect(await slugs('READING')).not.toContain('dutch-epub');
        expect((await gql(GET, { bookId: book }, boris)).data).toEqual({
          readingProgress: null,
        });
        const refused = await save({ chapter: 2, at: 0, progress: 0.3 });
        expect(refused.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
      } finally {
        await withdraw(null);
      }
      expect(await slugs('READING')).toContain('dutch-epub');
    });

    it('forgets the places in a book deleted from the catalog', async () => {
      await getDb(app).delete(books).where(eq(books.id, other));
      expect(
        await getDb(app)
          .select()
          .from(readingProgress)
          .where(eq(readingProgress.bookId, other)),
      ).toEqual([]);
    });
  });

  describe('the feed for you', () => {
    const FEED = /* GraphQL */ `
      query ($after: String) {
        forYou(after: $after) {
          personal
          next
          items {
            kind
            id
            related
            item {
              ... on Painting {
                slug
              }
            }
          }
        }
      }
    `;
    type Page = {
      personal: boolean;
      next: string | null;
      items: {
        kind: string;
        id: string;
        related: boolean;
        item: { slug?: string };
      }[];
    };
    const feed = async (cookie = '', after?: string) =>
      (await gql<{ forYou: Page }>(FEED, { after }, cookie)).data!.forYou;
    const paintingsOf = (page: Page) =>
      page.items.filter((i) => i.kind === 'PAINTING').map((i) => i.item.slug);
    const like = (item: { kind: string; id: string }, cookie: string) =>
      gql(
        `mutation ($item: WorkRefInput!) { like(item: $item) { liked } }`,
        { item },
        cookie,
      );

    beforeAll(async () => {
      const db = getDb(app);
      await db.delete(likes);
      // Every painting ready to show: an image each, and enriched.
      for (const [i, p] of [
        catalog.paintings.milkmaid,
        catalog.paintings.wave,
        catalog.paintings.icon,
      ].entries()) {
        const [image] = await db
          .insert(imageUploads)
          .values({
            originalUrl: `https://example.com/feed-${i}.jpg`,
            status: 'ready',
          })
          .returning();
        await db
          .update(paintings)
          .set({ imageId: image!.id })
          .where(eq(paintings.id, p.id));
      }
      await db.update(paintings).set({ enrichedAt: new Date() });
    });

    it('gives a guest the most liked works first, then the rest', async () => {
      await like(wave(), anna);
      const page = await feed();
      expect(page.personal).toBe(false);
      expect(paintingsOf(page)[0]).toBe('the-great-wave');
      expect(new Set(paintingsOf(page))).toEqual(
        new Set([
          'the-great-wave',
          'girl-with-a-pearl-earring',
          'the-milkmaid',
          'anonymous-icon',
        ]),
      );
      expect(page.items.every((i) => !i.related)).toBe(true);
      // The same order all day.
      expect(await feed()).toEqual(page);
    });

    it('puts works like the ones a member liked first, without those', async () => {
      expect((await feed(boris)).personal).toBe(false);
      await like(pearl(), boris);
      const page = await feed(boris);
      expect(page.personal).toBe(true);
      // The milkmaid: Vermeer's, baroque. The wave: calm, like the pearl. The icon: nothing.
      expect(paintingsOf(page)).toEqual([
        'the-milkmaid',
        'the-great-wave',
        'anonymous-icon',
      ]);
      expect(
        page.items.find((i) => i.item.slug === 'anonymous-icon')?.related,
      ).toBe(false);
      expect(
        page.items.find((i) => i.item.slug === 'the-milkmaid')?.related,
      ).toBe(true);
    });

    it('counts a liked artist as liking their work', async () => {
      await like({ kind: 'ARTIST', id: catalog.artists.hokusai.id }, boris);
      expect(paintingsOf(await feed(boris))[0]).toBe('the-great-wave');
    });

    it('goes on page by page, and refuses a cursor it never gave', async () => {
      const first = await feed();
      expect(first.next).toBe('1');
      const second = await feed('', first.next!);
      // Four ready paintings fill page one; page two has none of them again.
      expect(paintingsOf(second)).toEqual([]);
      const bad = await gql(FEED, { after: 'soon' });
      expect(bad.errors?.[0]?.message).toMatch(/No such page/);
      expect((await gql(FEED, { after: '200' })).errors?.[0]?.message).toMatch(
        /No such page/,
      );
    });

    it('keeps to novels as long to read as asked', async () => {
      // The Dutch novel is the one with a book to read: 100 minutes (above).
      await getDb(app)
        .update(novels)
        .set({ enrichedAt: new Date() })
        .where(eq(novels.slug, 'dutch-novel'));
      const novelsOf = async (length: string) =>
        (
          await gql<{ forYou: Page }>(
            `query ($length: ReadingLength) {
              forYou(length: $length) { items { kind item { ... on Novel { slug } } } }
            }`,
            { length },
          )
        )
          .data!.forYou.items.filter((i) => i.kind === 'NOVEL')
          .map((i) => i.item.slug);
      expect(await novelsOf('THREE_HOURS')).toEqual(['dutch-novel']);
      expect(await novelsOf('AN_HOUR')).toEqual([]);
      const bad = await gql(`{ forYou(length: FOREVER) { next } }`);
      expect(bad.errors?.[0]?.extensions?.code).toBe(
        'GRAPHQL_VALIDATION_FAILED',
      );
    });

    it('finds the works most like one, for anyone', async () => {
      const RELATED = /* GraphQL */ `
        query (
          $item: WorkRefInput!
          $kind: WorkKind
          $first: Int
          $offset: Int
        ) {
          related(item: $item, kind: $kind, first: $first, offset: $offset) {
            kind
            related
            item {
              ... on Painting {
                slug
              }
            }
          }
        }
      `;
      type Row = { kind: string; related: boolean; item: { slug?: string } };
      const related = async (vars: Record<string, unknown>) =>
        (await gql<{ related: Row[] }>(RELATED, vars)).data?.related;
      // The pearl: the milkmaid (Vermeer's, baroque), then the wave (calm); never the icon or
      // the pearl itself.
      expect(await related({ item: pearl() })).toEqual([
        { kind: 'PAINTING', related: true, item: { slug: 'the-milkmaid' } },
        { kind: 'PAINTING', related: true, item: { slug: 'the-great-wave' } },
      ]);
      expect(
        (await related({ item: pearl(), first: 1, offset: 1 }))?.map(
          (r) => r.item.slug,
        ),
      ).toEqual(['the-great-wave']);
      // From an artist: their paintings.
      expect(
        (
          await related({
            item: { kind: 'ARTIST', id: catalog.artists.hokusai.id },
            kind: 'PAINTING',
          })
        )?.[0]?.item.slug,
      ).toBe('the-great-wave');
      expect(await related({ item: { kind: 'PAINTING', id: 'nope' } })).toEqual(
        [],
      );
      for (const vars of [
        { item: pearl(), first: 49 },
        { item: pearl(), offset: 480 },
        { item: pearl(), kind: 'ARTIST' },
      ])
        expect((await gql(RELATED, vars)).errors?.[0]?.message).toMatch(
          /first|as far|Related works/,
        );
    });
  });
});
