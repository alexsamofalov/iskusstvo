import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import { CoreModule } from '../../src/core.module.js';
import { imageUploads } from '../../src/db/schema.js';
import { ImagesModule } from '../../src/images/images.module.js';
import {
  assetsOf,
  CONTENT_HASH_INDEX,
  ImagesRepository,
  isUniqueViolation,
  type ImageAssets,
} from '../../src/images/images.repository.js';
import { getDb, resetState } from '../helpers/services.js';

const READY: ImageAssets = {
  width: 3000,
  height: 2000,
  ratio: 1.5,
  dominantColor: '#a0b0c0',
  placeholder: 'HBkSHYSIeHiPiHh8eJd4eTN0EEQG',
  rawImage: 'images/x/original.jpg',
  image: 'images/x/image.0000000a.avif',
  imageSocial: 'images/x/social.0000000a.jpg',
  desktopThumb: 'images/x/desktop.0000000a.avif',
  mobileThumb: 'images/x/mobile.0000000a.avif',
};

describe('ImagesRepository + migration (Postgres)', () => {
  let app: INestApplicationContext;
  let repo: ImagesRepository;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule],
    }).compile();
    app = await moduleRef.init();
    repo = app.get(ImagesRepository);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await resetState(app);
  });

  describe('schema', () => {
    it('has a UNIQUE index on original_url', async () => {
      const { rows } = await getDb(app).execute<{ indexdef: string }>(
        sql`SELECT indexdef FROM pg_indexes WHERE tablename = 'image_uploads' AND indexname = 'image_uploads_original_url_key'`,
      );
      expect(rows[0]?.indexdef).toMatch(
        /CREATE UNIQUE INDEX .* \(original_url\)/,
      );
    });

    it('generates UUIDv7 ids in time order and sets defaults', async () => {
      const a = await repo.insertIfAbsent('https://example.com/1.jpg');
      const b = await repo.insertIfAbsent('https://example.com/2.jpg');
      expect(a?.id[14]).toBe('7'); // version nibble
      expect(a!.id < b!.id).toBe(true);
      expect(a).toMatchObject({
        status: 'pending',
        error: null,
        width: null,
        image: null,
      });
      expect(a?.dateAdd).toBeInstanceOf(Date);
    });

    it('enforces the status enum at the database level', async () => {
      await expect(
        getDb(app).execute(
          sql`INSERT INTO image_uploads (original_url, status) VALUES ('https://x.test/a', 'bogus')`,
        ),
      ).rejects.toMatchObject({
        // Drizzle wraps the driver error; the Postgres message is in `cause`.
        cause: {
          message: expect.stringMatching(/invalid input value for enum/),
        },
      });
    });

    it('rejects duplicate URLs at the database level', async () => {
      await getDb(app)
        .insert(imageUploads)
        .values({ originalUrl: 'https://x.test/dup' });
      await expect(
        getDb(app)
          .insert(imageUploads)
          .values({ originalUrl: 'https://x.test/dup' }),
      ).rejects.toThrow();
    });
  });

  it('insertIfAbsent returns undefined on conflict', async () => {
    expect(
      await repo.insertIfAbsent('https://example.com/a.jpg'),
    ).toBeDefined();
    expect(
      await repo.insertIfAbsent('https://example.com/a.jpg'),
    ).toBeUndefined();
  });

  it('finds by id and url', async () => {
    const row = await repo.insertIfAbsent('https://example.com/a.jpg');
    expect(await repo.findById(row!.id)).toMatchObject({ id: row!.id });
    expect(await repo.findByUrl('https://example.com/a.jpg')).toMatchObject({
      id: row!.id,
    });
    expect(
      await repo.findById('00000000-0000-7000-8000-000000000000'),
    ).toBeUndefined();
  });

  it('walks the status lifecycle and bumps updated_at', async () => {
    const row = (await repo.insertIfAbsent('https://example.com/a.jpg'))!;
    await new Promise((r) => setTimeout(r, 20));

    await repo.markProcessing(row.id);
    const processing = (await repo.findById(row.id))!;
    expect(processing.status).toBe('processing');
    expect(processing.updatedAt.getTime()).toBeGreaterThan(
      row.updatedAt.getTime(),
    );

    await repo.markReady(row.id, { ...READY, contentSha256: 'd'.repeat(64) });
    expect(await repo.findById(row.id)).toMatchObject({
      status: 'ready',
      error: null,
      ...READY,
    });
  });

  it('markFailed truncates very long errors', async () => {
    const row = (await repo.insertIfAbsent('https://example.com/a.jpg'))!;
    await repo.markFailed(row.id, 'x'.repeat(5000));
    const failed = (await repo.findById(row.id))!;
    expect(failed.status).toBe('failed');
    expect(failed.error).toHaveLength(1000);
  });

  it('resetFailed only resets failed rows', async () => {
    const row = (await repo.insertIfAbsent('https://example.com/a.jpg'))!;
    expect(await repo.resetFailed(row.id)).toBeUndefined(); // pending → no-op

    await repo.markFailed(row.id, 'boom');
    expect(await repo.resetFailed(row.id)).toMatchObject({
      status: 'pending',
      error: null,
    });
  });

  describe('uploads', () => {
    it('insertUpload creates an awaiting upload with no URL', async () => {
      const row = await repo.insertUpload();
      expect(row).toMatchObject({
        source: 'upload',
        status: 'awaiting_upload',
        originalUrl: null,
      });
    });

    it('allows any number of uploads (NULL URLs do not collide)', async () => {
      await repo.insertUpload();
      await expect(repo.insertUpload()).resolves.toBeDefined();
    });

    it('the database insists: URL imports have a URL, uploads have none', async () => {
      const db = getDb(app);
      await expect(
        db.insert(imageUploads).values({ source: 'url' }),
      ).rejects.toMatchObject({
        cause: { constraint: 'image_uploads_source_url_check' },
      });
      await expect(
        db
          .insert(imageUploads)
          .values({ source: 'upload', originalUrl: 'https://x.test/a.jpg' }),
      ).rejects.toMatchObject({
        cause: { constraint: 'image_uploads_source_url_check' },
      });
    });

    it('markUploaded moves an awaiting or failed upload to pending, exactly once', async () => {
      const row = await repo.insertUpload();
      const [first, second] = await Promise.all([
        repo.markUploaded(row.id),
        repo.markUploaded(row.id),
      ]);
      expect([first, second].filter(Boolean)).toHaveLength(1); // one winner
      expect((await repo.findById(row.id))?.status).toBe('pending');

      await repo.markFailed(row.id, 'timeout');
      await expect(repo.markUploaded(row.id)).resolves.toMatchObject({
        status: 'pending',
        error: null,
      });
    });

    it('finds abandoned uploads by age and deletes them only while still awaiting', async () => {
      const old = await repo.insertUpload();
      const completed = await repo.insertUpload();
      await repo.markUploaded(completed.id);
      const url = (await repo.insertIfAbsent('https://example.com/old.jpg'))!;
      const future = new Date(Date.now() + 60_000);

      const found = await repo.findAbandonedUploads(future);
      expect(found).toEqual([old.id]); // not the completed upload, not the URL import
      expect(await repo.findAbandonedUploads(old.dateAdd)).toEqual([]); // too recent

      await expect(repo.deleteAwaitingUpload(old.id)).resolves.toBe(true);
      await expect(repo.deleteAwaitingUpload(completed.id)).resolves.toBe(
        false,
      );
      await expect(repo.deleteAwaitingUpload(url.id)).resolves.toBe(false);
      expect(await repo.findById(old.id)).toBeUndefined();
    });

    it('has a partial index for the abandoned-upload query', async () => {
      const { rows } = await getDb(app).execute<{ indexdef: string }>(
        sql`SELECT indexdef FROM pg_indexes WHERE indexname = 'image_uploads_awaiting_upload_date_add_idx'`,
      );
      expect(rows[0]?.indexdef).toMatch(/WHERE \(status = 'awaiting_upload'/);
    });

    it('markUploaded never touches URL imports', async () => {
      const row = (await repo.insertIfAbsent('https://example.com/u.jpg'))!;
      await repo.markFailed(row.id, 'x');
      await expect(repo.markUploaded(row.id)).resolves.toBeUndefined();
    });
  });

  describe('keyset listing', () => {
    async function insertAt(url: string, dateAdd: Date) {
      const [row] = await getDb(app)
        .insert(imageUploads)
        .values({ originalUrl: url, dateAdd })
        .returning();
      return row;
    }

    it('lists newest first and pages with a cursor', async () => {
      for (let i = 0; i < 5; i++)
        await repo.insertIfAbsent(`https://example.com/${i}.jpg`);
      const first = await repo.listPage(2);
      expect(first.hasNextPage).toBe(true);
      expect(first.items.map((r) => r.originalUrl)).toEqual([
        'https://example.com/4.jpg',
        'https://example.com/3.jpg',
      ]);

      const last = first.items.at(-1)!;
      const second = await repo.listPage(10, {
        dateAdd: last.dateAdd,
        id: last.id,
      });
      expect(second.hasNextPage).toBe(false);
      expect(second.items.map((r) => r.originalUrl)).toEqual([
        'https://example.com/2.jpg',
        'https://example.com/1.jpg',
        'https://example.com/0.jpg',
      ]);
      expect(await repo.count()).toBe(5);
    });

    it('never skips or repeats rows that share a timestamp (id breaks ties)', async () => {
      const same = new Date('2026-12-17T10:00:00Z');
      for (let i = 0; i < 7; i++)
        await insertAt(`https://example.com/tie-${i}.jpg`, same);
      const seen: string[] = [];
      let after: { dateAdd: Date; id: string } | undefined;
      for (;;) {
        const page = await repo.listPage(3, after);
        seen.push(...page.items.map((r) => r.id));
        if (!page.hasNextPage) break;
        const tail = page.items.at(-1)!;
        after = { dateAdd: tail.dateAdd, id: tail.id };
      }
      expect(seen).toHaveLength(7);
      expect(new Set(seen).size).toBe(7);
      expect(seen).toEqual(seen.toSorted().toReversed()); // uuidv7 order within the same instant
    });

    it('returns an empty last page', async () => {
      expect(await repo.listPage(5)).toEqual({ items: [], hasNextPage: false });
    });

    it('uses the (date_add, id) index for the cursor query', async () => {
      for (let i = 0; i < 50; i++)
        await repo.insertIfAbsent(`https://example.com/p${i}.jpg`);
      await getDb(app).execute(sql`ANALYZE image_uploads`);
      await getDb(app).execute(sql`SET enable_seqscan = off`); // tiny table: force the planner to show its index choice
      const plan = await getDb(app).execute(sql`
        EXPLAIN SELECT * FROM image_uploads
        WHERE (date_add, id) < (now(), '01a28679-0000-7000-8000-000000000000'::uuid)
        ORDER BY date_add DESC, id DESC LIMIT 21`);
      await getDb(app).execute(sql`RESET enable_seqscan`);
      const text = plan.rows.map((r) => Object.values(r)[0]).join('\n');
      expect(text).toContain(
        'Index Scan Backward using image_uploads_date_add_id_idx',
      );
      expect(text).not.toContain('Sort');
    });
  });

  describe('content-hash dedup', () => {
    const HASH = 'c'.repeat(64);

    it('finds a ready original by hash, but not itself, aliases or unfinished rows', async () => {
      const a = (await repo.insertIfAbsent('https://example.com/a.jpg'))!;
      const b = (await repo.insertIfAbsent('https://example.com/b.jpg'))!;
      expect(await repo.findReadyByHash(HASH, b.id)).toBeUndefined();

      await repo.markReady(a.id, { ...READY, contentSha256: HASH });
      expect(await repo.findReadyByHash(HASH, b.id)).toMatchObject({
        id: a.id,
      });
      expect(await repo.findReadyByHash(HASH, a.id)).toBeUndefined();
    });

    it('markAlias copies the files and links the original', async () => {
      const a = (await repo.insertIfAbsent('https://example.com/a.jpg'))!;
      const b = (await repo.insertIfAbsent('https://example.com/b.jpg'))!;
      await repo.markReady(a.id, { ...READY, contentSha256: HASH });
      await repo.markAlias(b.id, (await repo.findById(a.id))!);

      expect(await repo.findById(b.id)).toMatchObject({
        ...READY,
        status: 'ready',
        duplicateOf: a.id,
        contentSha256: HASH,
      });
      // An alias is not itself a dedup target.
      const c = (await repo.insertIfAbsent('https://example.com/c.jpg'))!;
      expect(await repo.findReadyByHash(HASH, c.id)).toMatchObject({
        id: a.id,
      });
    });

    it('the unique index allows one original per hash, any number of aliases', async () => {
      const a = (await repo.insertIfAbsent('https://example.com/a.jpg'))!;
      const b = (await repo.insertIfAbsent('https://example.com/b.jpg'))!;
      await repo.markReady(a.id, { ...READY, contentSha256: HASH });

      const error = await repo
        .markReady(b.id, { ...READY, contentSha256: HASH })
        .catch((e: unknown) => e);
      expect(isUniqueViolation(error, CONTENT_HASH_INDEX)).toBe(true);
      expect(isUniqueViolation(new Error('x'), CONTENT_HASH_INDEX)).toBe(false);

      await repo.markAlias(b.id, (await repo.findById(a.id))!); // fine: aliases are excluded
    });

    it('updateAliases repoints every alias after a reprocess', async () => {
      const a = (await repo.insertIfAbsent('https://example.com/a.jpg'))!;
      const b = (await repo.insertIfAbsent('https://example.com/b.jpg'))!;
      await repo.markReady(a.id, { ...READY, contentSha256: HASH });
      await repo.markAlias(b.id, (await repo.findById(a.id))!);

      const assets = { ...READY, image: 'images/a/image.99999999.avif' };
      await expect(repo.updateAliases(a.id, assets)).resolves.toBe(1);
      expect(await repo.findById(b.id)).toMatchObject({
        image: 'images/a/image.99999999.avif',
      });
      expect(assetsOf((await repo.findById(b.id))!)).toEqual(assets);
    });
  });
});
