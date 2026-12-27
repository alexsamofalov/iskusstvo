import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { asc, eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { ADMIN_KEY_HEADER } from '../../src/common/admin-key.guard.js';
import {
  artistImages,
  books,
  imageUploads,
  musicAlbums,
  musicTracks,
  novels,
  poems,
} from '../../src/db/schema/index.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedBooks, seedLiterature } from '../helpers/literature.js';
import { seedMusic } from '../helpers/music.js';
import { getDb, resetState } from '../helpers/services.js';

const ADMIN_KEY = process.env.ADMIN_API_KEY!;

interface GqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
}
interface Attached {
  attachImage: {
    created: boolean;
    image: { id: string; license: string | null };
  };
}

const ATTACH = /* GraphQL */ `
  mutation Attach(
    $target: AttachTarget!
    $slug: String!
    $url: String!
    $license: ImageLicense
    $credit: String
  ) {
    attachImage(
      target: $target
      slug: $slug
      url: $url
      license: $license
      credit: $credit
    ) {
      created
      image {
        id
        license
      }
    }
  }
`;

describe('attachImage (real Postgres)', () => {
  let app: INestApplication<App>;
  let catalog: Awaited<ReturnType<typeof seedCatalog>>;
  let music: Awaited<ReturnType<typeof seedMusic>>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<App>>();
    await app.init();
    await resetState(app);
    catalog = await seedCatalog(getDb(app));
    music = await seedMusic(getDb(app), catalog);
    await seedBooks(
      getDb(app),
      catalog,
      await seedLiterature(getDb(app), catalog),
    );
  });

  afterAll(async () => {
    await app?.close();
  });

  function attach(
    variables: Record<string, unknown>,
    headers: Record<string, string> = { [ADMIN_KEY_HEADER]: ADMIN_KEY },
  ) {
    return request(app.getHttpServer())
      .post('/graphql')
      .set(headers)
      .send({ query: ATTACH, variables })
      .then((res) => res.body as GqlResponse<Attached>);
  }

  it('sets the cover of an album and of a track, with the license given', async () => {
    const res = await attach({
      target: 'ALBUM',
      slug: 'at-yasnaya-polyana',
      url: 'https://example.com/album-cover.jpg',
      license: 'PD',
      credit: 'Archive',
    });
    expect(res.errors).toBeUndefined();
    expect(res.data!.attachImage).toMatchObject({
      created: true,
      image: { license: 'PD' },
    });
    const db = getDb(app);
    const [album] = await db
      .select()
      .from(musicAlbums)
      .where(eq(musicAlbums.id, music.album.id));
    expect(album.imageId).toBe(res.data!.attachImage.image.id);
    const [image] = await db
      .select()
      .from(imageUploads)
      .where(eq(imageUploads.id, album.imageId!));
    expect(image).toMatchObject({ license: 'pd', credit: 'Archive' });

    const track = await attach({
      target: 'TRACK',
      slug: 'waltz-in-f',
      url: 'https://example.com/album-cover.jpg',
    });
    expect(track.data!.attachImage.created).toBe(false); // the same image
    const [waltz] = await db
      .select()
      .from(musicTracks)
      .where(eq(musicTracks.id, music.tracks.waltz.id));
    expect(waltz.imageId).toBe(album.imageId);
  });

  it('sets the picture of a book, a novel and a poem', async () => {
    const db = getDb(app);
    const targets = [
      ['BOOK', 'voyna-i-mir-1869', books],
      ['NOVEL', 'war-and-peace', novels],
      ['POEM', 'the-wave', poems],
    ] as const;
    for (const [target, slug, table] of targets) {
      const url = `https://example.com/${slug}.jpg`;
      const res = await attach({ target, slug, url, license: 'PD' });
      expect(res.errors).toBeUndefined();
      const [row] = await db
        .select({ imageId: table.imageId })
        .from(table)
        .where(eq(table.slug, slug));
      expect(row!.imageId).toBe(res.data!.attachImage.image.id);
    }
    const unknown = await attach({
      target: 'POEM',
      slug: 'no-such-poem',
      url: 'https://example.com/x.jpg',
    });
    expect(unknown.errors?.[0]?.message).toBe(
      'No poem with the slug "no-such-poem"',
    );
  });

  it('adds an image to an artist after their others, once', async () => {
    const url = 'https://example.com/hokusai-late.jpg';
    expect(
      (await attach({ target: 'ARTIST', slug: 'katsushika-hokusai', url }))
        .errors,
    ).toBeUndefined();
    expect(
      (await attach({ target: 'ARTIST', slug: 'katsushika-hokusai', url }))
        .errors,
    ).toBeUndefined();
    const rows = await getDb(app)
      .select({ position: artistImages.position })
      .from(artistImages)
      .where(eq(artistImages.artistId, catalog.artists.hokusai.id))
      .orderBy(asc(artistImages.position));
    expect(rows.map((r) => r.position)).toEqual([0, 1, 2]);

    const taken = await attach({ target: 'ARTIST', slug: 'leo-tolstoy', url });
    expect(taken.errors?.[0]).toMatchObject({
      message: expect.stringContaining("already another artist's"),
      extensions: { code: 'BAD_USER_INPUT' },
    });
  });

  it('refuses an unknown slug, a credit without a license, and no admin key', async () => {
    const unknown = await attach({
      target: 'ALBUM',
      slug: 'nope',
      url: 'https://example.com/x.jpg',
    });
    expect(unknown.errors?.[0]).toMatchObject({
      message: 'No album with the slug "nope"',
      extensions: { code: 'BAD_USER_INPUT' },
    });
    const credit = await attach({
      target: 'TRACK',
      slug: 'waltz-in-f',
      url: 'https://example.com/x.jpg',
      credit: 'Me',
    });
    expect(credit.errors?.[0].message).toBe('A credit needs a license');
    const denied = await attach(
      { target: 'TRACK', slug: 'waltz-in-f', url: 'https://example.com/x.jpg' },
      {},
    );
    expect(denied.errors?.[0].message).toMatch(/admin/i);
  });
});
