import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { Storage } from '@nestjs/storage';
import { eq } from 'drizzle-orm';
import { AppModule } from '../../src/app.module.js';
import { imageUploads } from '../../src/db/schema.js';
import { PUBLIC_DISK, RAW_DISK } from '../../src/storage/storage.config.js';
import { ADMIN_KEY_HEADER } from '../../src/common/admin-key.guard.js';
import { ImageDownloader } from '../../src/images/image-downloader.js';
import { ImagesWorkerModule } from '../../src/images/images.module.js';
import { safeDownload } from '../../src/images/safe-download.js';
import { makeImage } from '../helpers/fixtures.js';
import {
  sendImage,
  startTestServer,
  type TestServer,
} from '../helpers/http-server.js';
import {
  getDb,
  resetState,
  toInternalS3Url,
  waitFor,
} from '../helpers/services.js';

const ADMIN_KEY = process.env.ADMIN_API_KEY!;

const IMPORT = /* GraphQL */ `
  mutation Import($url: String!, $retryFailed: Boolean) {
    importImage(url: $url, retryFailed: $retryFailed) {
      created
      queued
      image {
        id
        originalUrl
        status
      }
    }
  }
`;
const IMAGE = /* GraphQL */ `
  query Image($id: ID!) {
    image(id: $id) {
      id
      status
      error
      width
      height
      ratio
      dateAdd
      dominantColor
      placeholder
      duplicateOf {
        id
      }
      urls {
        image
        social
        desktopThumb
        mobileThumb
      }
    }
  }
`;

interface GqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
}

async function createApp(
  overrideDownloader?: ImageDownloader,
): Promise<INestApplication<App>> {
  let builder = Test.createTestingModule({
    imports: [AppModule, ImagesWorkerModule],
  });
  if (overrideDownloader)
    builder = builder
      .overrideProvider(ImageDownloader)
      .useValue(overrideDownloader);
  const app = (await builder.compile()).createNestApplication<
    INestApplication<App>
  >();
  await app.init();
  return app;
}

function gql<T>(
  app: INestApplication<App>,
  query: string,
  variables: Record<string, unknown> = {},
  headers: Record<string, string> = { [ADMIN_KEY_HEADER]: ADMIN_KEY },
): Promise<GqlResponse<T>> {
  return request(app.getHttpServer())
    .post('/graphql')
    .set(headers)
    .send({ query, variables })
    .then((res) => res.body as GqlResponse<T>);
}

type ImportData = {
  importImage: {
    created: boolean;
    queued: boolean;
    image: { id: string; status: string };
  };
};
type ImageData = {
  image: {
    id: string;
    status: string;
    error: string | null;
    width: number | null;
    height: number | null;
    ratio: number | null;
    dominantColor: string | null;
    placeholder: string | null;
    duplicateOf: { id: string } | null;
    urls: Record<
      'image' | 'social' | 'desktopThumb' | 'mobileThumb',
      string | null
    >;
  } | null;
};

/** GraphQL serializes enum values by name: PENDING, PROCESSING, READY, FAILED. */
function waitForStatus(
  app: INestApplication<App>,
  id: string,
  status: 'READY' | 'FAILED',
) {
  return waitFor(
    async () => {
      const res = await gql<ImageData>(app, IMAGE, { id });
      return res.data?.image?.status === status ? res.data.image : undefined;
    },
    { what: `image ${id} to become ${status}` },
  );
}

describe('Image import (GraphQL API + worker, real services)', () => {
  let app: INestApplication<App>;
  let source: TestServer;

  beforeAll(async () => {
    app = await createApp();
    source = await startTestServer();
  });

  afterAll(async () => {
    await source?.close();
    await app?.close();
  });

  beforeEach(async () => {
    await resetState(app);
    source.routes.clear();
    source.requests.length = 0;
  });

  it('GET /health and /health/live answer without dependencies', async () => {
    for (const path of ['/health', '/health/live']) {
      const res = await request(app.getHttpServer()).get(path).expect(200);
      expect(res.body).toMatchObject({ status: 'ok' });
    }
  });

  it('GET /health/ready checks Postgres, Redis and S3 for real', async () => {
    const res = await request(app.getHttpServer())
      .get('/health/ready')
      .expect(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      info: {
        postgres: { status: 'up' },
        redis: { status: 'up' },
        s3: { status: 'up' },
        outbox: { status: 'up', deadLetters: 0 },
      },
    });
  });

  describe('queue dashboard (/admin/queues)', () => {
    it('asks the browser for a login without the admin key', async () => {
      const res = await request(app.getHttpServer())
        .get('/admin/queues')
        .expect(401);
      expect(res.headers['www-authenticate']).toMatch(/^Basic realm=/);
    });

    it('serves the UI and lists both queues with the key (Basic auth)', async () => {
      const auth = { user: 'admin', pass: ADMIN_KEY };
      const ui = await request(app.getHttpServer())
        .get('/admin/queues')
        .auth(auth.user, auth.pass)
        .expect(200);
      expect(ui.text).toContain('<html');

      const api = await request(app.getHttpServer())
        .get('/admin/queues/api/queues')
        .auth(auth.user, auth.pass)
        .expect(200);
      const names = (api.body as { queues: { name: string }[] }).queues.map(
        (q) => q.name,
      );
      expect(names.toSorted()).toEqual(['image-import', 'image-maintenance']);
    });
  });

  describe('importImage authorization and validation', () => {
    it('requires the admin key', async () => {
      const res = await gql(
        app,
        IMPORT,
        { url: 'https://example.com/a.jpg' },
        {},
      );
      expect(res.errors?.[0].message).toBe('Missing or invalid admin key');
      expect(res.data).toBeNull();
    });

    it('rate-limits the import mutation per client (rate-limit headers present)', async () => {
      const res = await request(app.getHttpServer())
        .post('/graphql')
        .set(ADMIN_KEY_HEADER, ADMIN_KEY)
        .send({
          query: IMPORT,
          variables: { url: 'https://example.com/limited.jpg' },
        });
      expect(res.headers['x-ratelimit-limit']).toBe('1000');
      expect(Number(res.headers['x-ratelimit-remaining'])).toBeLessThan(1000);
    });

    it('rejects a wrong admin key', async () => {
      const res = await gql(
        app,
        IMPORT,
        { url: 'https://example.com/a.jpg' },
        { [ADMIN_KEY_HEADER]: 'wrong' },
      );
      expect(res.errors?.[0].message).toBe('Missing or invalid admin key');
    });

    it.each([
      'not a url',
      'ftp://example.com/a.jpg',
      'https://user:pw@example.com/a.jpg',
    ])('rejects invalid URL %j as BAD_USER_INPUT', async (url) => {
      const res = await gql(app, IMPORT, { url });
      expect(res.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    });
  });

  it('imports an image end to end: queue → worker → S3 → ready with 4 public URLs', async () => {
    source.routes.set(
      '/painting.jpg',
      sendImage(await makeImage({ width: 3000, height: 2000 })),
    );

    const imported = await gql<ImportData>(app, IMPORT, {
      url: `${source.url}/painting.jpg`,
    });
    expect(imported.errors).toBeUndefined();
    expect(imported.data?.importImage).toMatchObject({
      created: true,
      queued: true,
      image: { status: 'PENDING' },
    });

    const image = await waitForStatus(
      app,
      imported.data!.importImage.image.id,
      'READY',
    );
    expect(image).toMatchObject({
      width: 3000,
      height: 2000,
      ratio: 1.5,
      error: null,
      duplicateOf: null,
    });
    expect(image.dominantColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(Buffer.from(image.placeholder!, 'base64').length).toBeGreaterThan(5);
    // Content-versioned file names, safe to cache forever.
    expect(image.urls.image).toMatch(/\/image\.[0-9a-f]{8}\.avif$/);
    expect(image.urls.social).toMatch(/\/social\.[0-9a-f]{8}\.jpg$/);

    const expected = {
      image: { type: 'image/avif', format: 'heif', width: 2560, height: 1707 },
      desktopThumb: {
        type: 'image/avif',
        format: 'heif',
        width: 800,
        height: 533,
      },
      mobileThumb: {
        type: 'image/avif',
        format: 'heif',
        width: 480,
        height: 320,
      },
      social: { type: 'image/jpeg', format: 'jpeg', width: 1200, height: 630 },
    } as const;
    for (const [variant, spec] of Object.entries(expected)) {
      const url = image.urls[variant as keyof typeof expected];
      expect(url).toMatch(new RegExp(`^${process.env.S3_PUBLIC_ENDPOINT}/`));
      const res = await fetch(toInternalS3Url(url!)); // anonymous, like a browser
      expect(res.status, variant).toBe(200);
      expect(res.headers.get('content-type')).toBe(spec.type);
      const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
      expect(meta, variant).toMatchObject({
        format: spec.format,
        width: spec.width,
        height: spec.height,
      });
    }
    expect(source.requests).toEqual(['/painting.jpg']); // downloaded exactly once
  });

  it('does not download a duplicate URL again', async () => {
    source.routes.set(
      '/dup.png',
      sendImage(
        await makeImage({ width: 400, height: 300, format: 'png' }),
        'image/png',
      ),
    );
    const first = await gql<ImportData>(app, IMPORT, {
      url: `${source.url}/dup.png`,
    });
    await waitForStatus(app, first.data!.importImage.image.id, 'READY');

    const second = await gql<ImportData>(app, IMPORT, {
      url: `${source.url}/dup.png#again`,
    });
    expect(second.data?.importImage).toMatchObject({
      created: false,
      queued: false,
      image: { id: first.data!.importImage.image.id, status: 'READY' },
    });
    expect(source.requests).toEqual(['/dup.png']);
  });

  it('stores the same bytes behind two URLs once (the second becomes an alias)', async () => {
    const bytes = await makeImage({ width: 500, height: 400 });
    source.routes.set('/one.jpg', sendImage(bytes));
    source.routes.set('/mirror/two.jpg', sendImage(bytes));

    const one = await gql<ImportData>(app, IMPORT, {
      url: `${source.url}/one.jpg`,
    });
    const first = await waitForStatus(
      app,
      one.data!.importImage.image.id,
      'READY',
    );
    const two = await gql<ImportData>(app, IMPORT, {
      url: `${source.url}/mirror/two.jpg`,
    });
    const second = await waitForStatus(
      app,
      two.data!.importImage.image.id,
      'READY',
    );

    expect(second.id).not.toBe(first.id);
    expect(second.duplicateOf).toEqual({ id: first.id });
    expect(second.urls).toEqual(first.urls); // same files, nothing new stored
    expect(second).toMatchObject({
      width: 500,
      height: 400,
      placeholder: first.placeholder,
    });
  });

  describe('uploads by file (presigned URL)', () => {
    const CREATE = /* GraphQL */ `
      mutation Create($input: CreateImageUploadInput!) {
        createImageUpload(input: $input) {
          image {
            id
            source
            status
            originalUrl
          }
          upload {
            url
            method
            headers {
              name
              value
            }
            expiresAt
          }
        }
      }
    `;
    const COMPLETE = /* GraphQL */ `
      mutation Complete($id: ID!) {
        completeImageUpload(id: $id) {
          queued
          image {
            id
            status
          }
        }
      }
    `;
    type CreateData = {
      createImageUpload: {
        image: {
          id: string;
          source: string;
          status: string;
          originalUrl: string | null;
        };
        upload: {
          url: string;
          method: string;
          headers: { name: string; value: string }[];
          expiresAt: string;
        };
      };
    };
    type CompleteData = {
      completeImageUpload: {
        queued: boolean;
        image: { id: string; status: string };
      } | null;
    };

    async function create(file: Buffer, contentType = 'image/jpeg') {
      const res = await gql<CreateData>(app, CREATE, {
        input: { contentType, size: file.length },
      });
      expect(res.errors).toBeUndefined();
      return res.data!.createImageUpload;
    }

    /** What a browser or any client does with the presigned target. */
    function send(
      target: CreateData['createImageUpload']['upload'],
      body: Buffer,
    ) {
      return fetch(target.url, {
        method: target.method,
        headers: Object.fromEntries(
          target.headers
            .filter((h) => h.name !== 'content-length') // fetch sets it from the body
            .map((h) => [h.name, h.value]),
        ),
        body: new Uint8Array(body),
      });
    }

    it('create → PUT the file straight to storage → complete → ready', async () => {
      const file = await makeImage({ width: 800, height: 500, format: 'jpeg' });
      const { image, upload } = await create(file);
      expect(image).toMatchObject({
        source: 'UPLOAD',
        status: 'AWAITING_UPLOAD',
        originalUrl: null,
      });
      expect(upload.method).toBe('PUT');
      expect(new Date(upload.expiresAt).getTime()).toBeGreaterThan(Date.now());

      expect((await send(upload, file)).status).toBe(200);
      const done = await gql<CompleteData>(app, COMPLETE, { id: image.id });
      expect(done.data?.completeImageUpload).toEqual({
        queued: true,
        image: { id: image.id, status: 'PENDING' },
      });

      const ready = await waitForStatus(app, image.id, 'READY');
      expect(ready).toMatchObject({ width: 800, height: 500 });
      expect(ready.placeholder).toBeTruthy();
      expect((await fetch(toInternalS3Url(ready.urls.image!))).status).toBe(
        200,
      );

      // The upload was moved under the image's raw key; nothing is left in incoming/.
      const raw = app.get(Storage).disk(RAW_DISK);
      expect(await raw.exists(`incoming/${image.id}`)).toBe(false);
      expect(await raw.exists(`images/${image.id}/original.jpg`)).toBe(true);

      // Completing again changes nothing.
      const again = await gql<CompleteData>(app, COMPLETE, { id: image.id });
      expect(again.data?.completeImageUpload?.queued).toBe(false);
    });

    it('storage refuses a file of another size or type than was signed', async () => {
      const file = await makeImage({ width: 64, height: 64, format: 'jpeg' });
      const { upload } = await create(file);
      expect((await send(upload, Buffer.concat([file, file]))).status).toBe(
        403,
      );
      const wrongType = await fetch(upload.url, {
        method: 'PUT',
        headers: { 'content-type': 'image/png' },
        body: new Uint8Array(file),
      });
      expect(wrongType.status).toBe(403);
    });

    it('refuses to complete before the file has been sent', async () => {
      const { image } = await create(
        await makeImage({ width: 32, height: 32 }),
      );
      const res = await gql<CompleteData>(app, COMPLETE, { id: image.id });
      expect(res.errors?.[0]).toMatchObject({
        message: expect.stringMatching(/has not been uploaded yet/),
        extensions: { code: 'BAD_USER_INPUT' },
      });
    });

    it('an uploaded copy of an imported picture becomes its alias', async () => {
      const file = await makeImage({ width: 300, height: 200, format: 'jpeg' });
      source.routes.set('/same.jpg', sendImage(file, 'image/jpeg'));
      const imported = await gql<ImportData>(app, IMPORT, {
        url: `${source.url}/same.jpg`,
      });
      const originalId = imported.data!.importImage.image.id;
      await waitForStatus(app, originalId, 'READY');

      const { image, upload } = await create(file);
      await send(upload, file);
      await gql(app, COMPLETE, { id: image.id });
      const alias = await waitForStatus(app, image.id, 'READY');
      expect(alias.duplicateOf).toEqual({ id: originalId });
    });

    it('validates the request and needs the admin key', async () => {
      const bad = await gql(app, CREATE, {
        input: { contentType: 'image/svg+xml', size: 10 },
      });
      expect(bad.errors?.[0]).toMatchObject({
        message: expect.stringMatching(/Unsupported content type/),
        extensions: { code: 'BAD_USER_INPUT' },
      });
      const anon = await gql(
        app,
        CREATE,
        { input: { contentType: 'image/png', size: 10 } },
        {},
      );
      expect(anon.errors?.[0]?.message).toMatch(/admin key/i);
      const unknown = await gql<CompleteData>(app, COMPLETE, {
        id: '00000000-0000-7000-8000-000000000000',
      });
      expect(unknown.data?.completeImageUpload).toBeNull();
    });
  });

  it('reprocesses from the stored original: new versioned URLs, old files deleted', async () => {
    source.routes.set(
      '/re.jpg',
      sendImage(await makeImage({ width: 600, height: 400 })),
    );
    const res = await gql<ImportData>(app, IMPORT, {
      url: `${source.url}/re.jpg`,
    });
    const id = res.data!.importImage.image.id;
    await waitForStatus(app, id, 'READY');

    // Pretend the main variant was encoded by older settings: an old file under an old key.
    // (Reprocessing exists for changed settings; the same settings give the same bytes.)
    const oldKey = `images/${id}/image.00000000.avif`;
    await app.get(Storage).disk(PUBLIC_DISK).put(oldKey, Buffer.from('old'));
    await getDb(app)
      .update(imageUploads)
      .set({ image: oldKey })
      .where(eq(imageUploads.id, id));
    const before = await gql<ImageData>(app, IMAGE, { id });
    expect(before.data!.image!.urls.image).toContain('image.00000000.avif');

    // The source now serves other bytes: a reprocess must not pick them up.
    source.routes.set(
      '/re.jpg',
      sendImage(await makeImage({ width: 900, height: 600 })),
    );
    const requestsBefore = source.requests.length;
    const re = await gql<{
      reprocessImage: { id: string; status: string } | null;
    }>(app, `mutation($id: ID!) { reprocessImage(id: $id) { id status } }`, {
      id,
    });
    expect(re.data?.reprocessImage).toEqual({ id, status: 'READY' }); // stays ready meanwhile

    const after = await waitFor(
      async () => {
        const r = await gql<ImageData>(app, IMAGE, { id });
        const url = r.data?.image?.urls.image;
        return url && !url.includes('00000000') ? r.data!.image : undefined;
      },
      { what: 'reprocessed image' },
    );
    expect(after.width).toBe(600); // from the stored original, not the new source bytes
    expect(source.requests.length).toBe(requestsBefore); // nothing downloaded
    expect((await fetch(toInternalS3Url(after.urls.image!))).status).toBe(200);
    expect(
      (await fetch(toInternalS3Url(before.data!.image!.urls.image!))).status,
    ).toBe(404);
  });

  it('reprocessImage needs the admin key and returns null for unknown or unready images', async () => {
    const query = `mutation($id: ID!) { reprocessImage(id: $id) { id } }`;
    const anon = await gql(
      app,
      query,
      { id: '00000000-0000-7000-8000-000000000000' },
      {},
    );
    expect(anon.errors?.[0]?.message).toMatch(/admin key/i);
    for (const id of ['00000000-0000-7000-8000-000000000000', 'nope']) {
      const res = await gql<{ reprocessImage: null }>(app, query, { id });
      expect(res.data?.reprocessImage).toBeNull();
    }
  });

  it('waits exactly as long as a 429 Retry-After asks, then succeeds', async () => {
    const times: number[] = [];
    const jpeg = await makeImage({ width: 300, height: 200 });
    source.routes.set('/polite.jpg', (req, res) => {
      times.push(Date.now());
      if (times.length === 1)
        return void res.writeHead(429, { 'retry-after': '1' }).end();
      sendImage(jpeg)(req, res);
    });
    const res = await gql<ImportData>(app, IMPORT, {
      url: `${source.url}/polite.jpg`,
    });
    await waitForStatus(app, res.data!.importImage.image.id, 'READY');
    expect(times).toHaveLength(2);
    // The configured backoff in tests is 200 ms; Retry-After (1 s) wins.
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(950);
  });

  it('fails permanently on 404 without retrying', async () => {
    const res = await gql<ImportData>(app, IMPORT, {
      url: `${source.url}/missing.jpg`,
    });
    const image = await waitForStatus(
      app,
      res.data!.importImage.image.id,
      'FAILED',
    );
    expect(image.error).toBe('Source responded with HTTP 404');
    expect(image.urls.image).toBeNull();
    expect(source.requests).toEqual(['/missing.jpg']);
  });

  it('retries a transient 503 and then succeeds', async () => {
    let calls = 0;
    const jpeg = await makeImage({ width: 600, height: 400 });
    source.routes.set('/flaky.jpg', (req, res) => {
      calls++;
      if (calls === 1) return void res.writeHead(503).end();
      sendImage(jpeg)(req, res);
    });
    const res = await gql<ImportData>(app, IMPORT, {
      url: `${source.url}/flaky.jpg`,
    });
    await waitForStatus(app, res.data!.importImage.image.id, 'READY');
    expect(calls).toBe(2);
  });

  it('fails a non-image response and can be retried with retryFailed', async () => {
    source.routes.set('/later.jpg', (_req, res) =>
      res.writeHead(200, { 'content-type': 'text/html' }).end('<html>'),
    );
    const first = await gql<ImportData>(app, IMPORT, {
      url: `${source.url}/later.jpg`,
    });
    const id = first.data!.importImage.image.id;
    expect((await waitForStatus(app, id, 'FAILED')).error).toMatch(
      /Not a raster image/,
    );

    // Without retryFailed nothing happens; with it, the import runs again.
    const noRetry = await gql<ImportData>(app, IMPORT, {
      url: `${source.url}/later.jpg`,
    });
    expect(noRetry.data?.importImage.queued).toBe(false);

    source.routes.set(
      '/later.jpg',
      sendImage(await makeImage({ width: 300, height: 300 })),
    );
    const retry = await gql<ImportData>(app, IMPORT, {
      url: `${source.url}/later.jpg`,
      retryFailed: true,
    });
    expect(retry.data?.importImage).toMatchObject({
      created: false,
      queued: true,
    });
    await waitForStatus(app, id, 'READY');
  });

  describe('queries', () => {
    type Page = {
      images: {
        totalCount?: number;
        edges: { cursor: string; node: { originalUrl: string } }[];
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
      };
    };
    const PAGE = `query($first: Int, $after: String) {
      images(first: $first, after: $after) {
        totalCount
        edges { cursor node { originalUrl } }
        pageInfo { hasNextPage endCursor }
      }
    }`;

    it('paginates newest first with cursors', async () => {
      for (const n of [1, 2, 3]) {
        await gql(app, IMPORT, { url: `https://example.com/q${n}.jpg` });
      }
      const page1 = await gql<Page>(app, PAGE, { first: 2 });
      expect(page1.errors).toBeUndefined();
      expect(page1.data?.images.totalCount).toBe(3);
      expect(page1.data?.images.edges.map((e) => e.node.originalUrl)).toEqual([
        'https://example.com/q3.jpg',
        'https://example.com/q2.jpg',
      ]);
      expect(page1.data?.images.pageInfo).toEqual({
        hasNextPage: true,
        endCursor: page1.data?.images.edges[1].cursor,
      });

      const page2 = await gql<Page>(app, PAGE, {
        first: 2,
        after: page1.data!.images.pageInfo.endCursor,
      });
      expect(page2.data?.images.edges.map((e) => e.node.originalUrl)).toEqual([
        'https://example.com/q1.jpg',
      ]);
      expect(page2.data?.images.pageInfo.hasNextPage).toBe(false);
    });

    it('returns an empty page with a null endCursor', async () => {
      const res = await gql<Page>(app, PAGE, { first: 5 });
      expect(res.data?.images).toEqual({
        totalCount: 0,
        edges: [],
        pageInfo: { hasNextPage: false, endCursor: null },
      });
    });

    it.each([
      [{ first: 0 }, 'first must be between 1 and 100'],
      [{ first: 101 }, 'first must be between 1 and 100'],
      [{ first: 5, after: 'bogus' }, 'Invalid cursor'],
    ])('rejects images(%j)', async (vars, message) => {
      const res = await gql(app, PAGE, vars);
      expect(res.errors?.[0]).toMatchObject({
        message,
        extensions: { code: 'BAD_USER_INPUT' },
      });
    });

    it.each(['00000000-0000-7000-8000-000000000000', 'not-a-uuid'])(
      'image(%s) is null',
      async (id) => {
        const res = await gql<ImageData>(app, IMAGE, { id });
        expect(res.errors).toBeUndefined();
        expect(res.data?.image).toBeNull();
      },
    );

    it('never exposes the raw original in the schema', async () => {
      const res = await gql<{ __type: { fields: { name: string }[] } }>(
        app,
        `{ __type(name: "Image") { fields { name } } }`,
      );
      const fields = res.data!.__type.fields.map((f) => f.name);
      expect(fields).toEqual(
        expect.arrayContaining([
          'id',
          'originalUrl',
          'status',
          'width',
          'height',
          'ratio',
          'dominantColor',
          'placeholder',
          'duplicateOf',
          'urls',
        ]),
      );
      expect(fields).not.toContain('rawImage');
    });
  });
});

describe('SSRF protection end to end', () => {
  let app: INestApplication<App>;
  let source: TestServer;

  beforeAll(async () => {
    // Same app, but with the production setting: private addresses are refused.
    const strict = {
      download: (url: string) =>
        safeDownload(url, {
          maxBytes: 10_000_000,
          timeoutMs: 5000,
          maxRedirects: 3,
          userAgent: 'e2e',
          allowPrivateHosts: false,
        }),
    } as ImageDownloader;
    app = await createApp(strict);
    source = await startTestServer();
    source.routes.set(
      '/internal.jpg',
      sendImage(await makeImage({ width: 100, height: 100 })),
    );
  });

  afterAll(async () => {
    await source?.close();
    await app?.close();
  });

  beforeEach(async () => {
    await resetState(app);
  });

  it.each([
    ['loopback test server', () => `${source.url}/internal.jpg`],
    ['Postgres service by name', () => 'http://postgres:5432/'],
    [
      'cloud metadata endpoint',
      () => 'http://169.254.169.254/latest/meta-data/',
    ],
  ])('refuses to fetch %s', async (_name, makeUrl) => {
    const res = await gql<ImportData>(app, IMPORT, { url: makeUrl() });
    const image = await waitForStatus(
      app,
      res.data!.importImage.image.id,
      'FAILED',
    );
    expect(image.error).toMatch(/non-public address/);
    expect(source.requests).toHaveLength(0);
  });
});
