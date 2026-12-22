import type { Outbox } from '@nestjs/outbox';
import type { Queue } from 'bullmq';
import { configService } from '../../test/helpers/env.js';
import { audioRow, documentRow } from '../../test/helpers/rows.js';
import { audioImport } from '../audio/audio.definition.js';
import {
  AUDIO_IMPORT_REQUESTED,
  audioDedupId,
} from '../audio/audio.constants.js';
import {
  DOCUMENT_DEFINITION,
  documentImport,
} from '../documents/document.definition.js';
import {
  DOCUMENT_IMPORT_REQUESTED,
  documentDedupId,
} from '../documents/document.constants.js';
import {
  createMediaImport,
  type MediaImport,
  type UploadRow,
} from './media-import.js';
import { StorageSource } from './storage-source.js';
import { InvalidSourceUrlError } from './url-normalize.js';

/** The pipelines differ only in their types (info, row); the tests treat them alike. */
type AnyPipeline = MediaImport<object, UploadRow>;

/** A kind of file whose table has no license columns: the book files' definition without them. */
const NO_RIGHTS = createMediaImport({
  ...DOCUMENT_DEFINITION,
  name: 'NoRights',
  queue: 'no-rights-import',
  topic: 'no-rights.import.requested',
  rights: false,
});

const TX = Symbol('tx');

const KINDS = [
  {
    name: 'audio',
    pipeline: audioImport as unknown as AnyPipeline,
    idKey: 'audioId',
    topic: AUDIO_IMPORT_REQUESTED,
    dedupId: audioDedupId,
    row: audioRow,
    file: 'song.mp3',
  },
  {
    name: 'book file',
    pipeline: documentImport as unknown as AnyPipeline,
    idKey: 'documentId',
    topic: DOCUMENT_IMPORT_REQUESTED,
    dedupId: documentDedupId,
    row: documentRow,
    file: 'novel.pdf',
  },
] as const;

describe.each(KINDS)('media import service: $name', (kind) => {
  function setup() {
    const repo = {
      insertIfAbsent: vi.fn(),
      findByUrl: vi.fn(),
      findById: vi.fn(),
      resetFailed: vi.fn(),
      setRightsIfMissing: vi.fn(),
      transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) =>
        work(TX),
      ),
    };
    const outbox = { add: vi.fn(), notify: vi.fn() };
    const held = new Map<string, string>();
    const queue = {
      add: vi.fn(
        async (
          _name: string,
          _data: unknown,
          opts: { jobId: string; deduplication: { id: string } },
        ) => {
          const existing = held.get(opts.deduplication.id);
          if (existing) return { id: existing };
          held.set(opts.deduplication.id, opts.jobId);
          return { id: opts.jobId };
        },
      ),
    };
    const disk = { delete: vi.fn() };
    type Args = ConstructorParameters<typeof kind.pipeline.Service>;
    const service = new kind.pipeline.Service(
      repo as unknown as Args[0],
      queue as unknown as Queue,
      outbox as unknown as Outbox,
      new StorageSource(configService()),
      disk as unknown as Args[4],
    );
    return { repo, outbox, queue, service, disk };
  }

  it('inserts the row and its import request in one transaction', async () => {
    const { repo, outbox, service } = setup();
    const row = kind.row();
    repo.insertIfAbsent.mockResolvedValue(row);

    const result = await service.enqueueImport(
      `https://EXAMPLE.com/${kind.file}#x`,
    );

    expect(repo.insertIfAbsent).toHaveBeenCalledWith(
      `https://example.com/${kind.file}`,
      TX,
    );
    expect(outbox.add).toHaveBeenCalledWith(TX, {
      topic: kind.topic,
      key: row.id,
      payload: { [kind.idKey]: row.id },
      headers: {},
    });
    expect(outbox.notify).toHaveBeenCalled();
    expect(result).toEqual({ item: row, created: true, queued: true });
  });

  it('stores a raw/ URL of our bucket in its canonical form', async () => {
    const { repo, service } = setup();
    repo.insertIfAbsent.mockResolvedValue(kind.row());
    await service.enqueueImport(
      `http://s3:9000/media/raw/uploads/${kind.file}?X-Amz-Signature=abc`,
    );
    expect(repo.insertIfAbsent).toHaveBeenCalledWith(
      `https://s3.iskusstvo.test/media/raw/uploads/${kind.file}`,
      TX,
    );
  });

  it('does nothing for a known URL, and retries a failed one only when asked', async () => {
    const { repo, outbox, service } = setup();
    const failed = kind.row({ status: 'failed', error: 'x' });
    repo.insertIfAbsent.mockResolvedValue(undefined);
    repo.findByUrl.mockResolvedValue(failed);

    expect(await service.enqueueImport(failed.originalUrl)).toEqual({
      item: failed,
      created: false,
      queued: false,
    });
    expect(outbox.add).not.toHaveBeenCalled();

    const reset = { ...failed, status: 'pending' as const, error: null };
    repo.resetFailed.mockResolvedValue(reset);
    expect(
      await service.enqueueImport(failed.originalUrl, { retryFailed: true }),
    ).toEqual({ item: reset, created: false, queued: true });
    expect(outbox.add).toHaveBeenCalledTimes(1);
  });

  it('refuses invalid URLs and a row that vanished', async () => {
    const { repo, service } = setup();
    await expect(
      service.enqueueImport(`ftp://x/${kind.file}`),
    ).rejects.toBeInstanceOf(InvalidSourceUrlError);
    repo.insertIfAbsent.mockResolvedValue(undefined);
    repo.findByUrl.mockResolvedValue(undefined);
    await expect(
      service.enqueueImport(`https://example.com/${kind.file}`),
    ).rejects.toThrow(/disappeared/);
  });

  it('queues one job per file while one is unfinished (deduplicated)', async () => {
    const { queue, service } = setup();
    expect(await service.queueImport('a')).toBe(true);
    expect(await service.queueImport('a')).toBe(false);
    expect(queue.add).toHaveBeenCalledWith(
      'import',
      { [kind.idKey]: 'a' },
      expect.objectContaining({ deduplication: { id: kind.dedupId('a') } }),
    );
  });

  it('delivers outbox messages to the queue', async () => {
    const { queue, service } = setup();
    await new kind.pipeline.RequestedHandler(service).enqueue({
      [kind.idKey]: 'b',
    });
    expect(queue.add).toHaveBeenCalledWith(
      'import',
      { [kind.idKey]: 'b' },
      expect.anything(),
    );
  });

  it('finds a row by id', async () => {
    const { repo, service } = setup();
    repo.findById.mockResolvedValue(kind.row());
    expect(await service.findById('x')).toEqual(kind.row());
  });
});

describe('media import service: remove', () => {
  it('deletes the rows and the stored files, carrying on past a file that fails', async () => {
    const deleted = [
      { file: 'audio/a/track.1.mp3', originalUrl: 'https://archive.org/a.mp3' },
      { file: null, originalUrl: 'https://archive.org/b.mp3' },
      { file: 'audio/c/track.3.mp3', originalUrl: 'https://archive.org/c.mp3' },
    ];
    const returning = vi.fn().mockResolvedValue(deleted);
    const repo = {
      db: { delete: () => ({ where: () => ({ returning }) }) },
    };
    const disk = {
      delete: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('gone')),
    };
    type Args = ConstructorParameters<typeof audioImport.Service>;
    const service = new audioImport.Service(
      repo as unknown as Args[0],
      {} as Queue,
      {} as Outbox,
      new StorageSource(configService()),
      disk as unknown as Args[4],
    );
    expect(await service.remove(['a', 'b', 'c'])).toBe(3);
    expect(disk.delete.mock.calls).toEqual([
      ['audio/a/track.1.mp3'],
      ['audio/c/track.3.mp3'],
    ]);
    expect(await service.remove([])).toBe(0);
  });

  it('deletes many files ten at a time', async () => {
    const deleted = Array.from({ length: 25 }, (_, i) => ({
      file: `books/${i}/book.1.epub`,
      originalUrl: `https://www.gutenberg.org/${i}.epub`,
    }));
    const repo = {
      db: {
        delete: () => ({
          where: () => ({ returning: () => Promise.resolve(deleted) }),
        }),
      },
    };
    let running = 0;
    let most = 0;
    const disk = {
      delete: vi.fn(async () => {
        most = Math.max(most, ++running);
        await new Promise((r) => setTimeout(r, 1));
        running--;
      }),
    };
    type Args = ConstructorParameters<typeof audioImport.Service>;
    const service = new audioImport.Service(
      repo as unknown as Args[0],
      {} as Queue,
      {} as Outbox,
      new StorageSource(configService()),
      disk as unknown as Args[4],
    );
    expect(await service.remove(deleted.map((_, i) => String(i)))).toBe(25);
    expect(disk.delete).toHaveBeenCalledTimes(25);
    expect(most).toBe(10);
  });
});

describe('media import service: rights', () => {
  function setup(pipeline: AnyPipeline, row: UploadRow) {
    const repo = {
      insertIfAbsent: vi.fn().mockResolvedValue(row),
      findByUrl: vi.fn(),
      setRightsIfMissing: vi.fn(),
      transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) =>
        work(TX),
      ),
    };
    type Args = ConstructorParameters<typeof pipeline.Service>;
    const service = new pipeline.Service(
      repo as unknown as Args[0],
      { add: vi.fn() } as unknown as Queue,
      { add: vi.fn(), notify: vi.fn() } as unknown as Outbox,
      new StorageSource(configService()),
      { delete: vi.fn() } as unknown as Args[4],
    );
    return { repo, service };
  }
  const rights = { license: 'pd' as const, credit: 'Musopen' };

  it('records an mp3 license, credit and source page', async () => {
    const { repo, service } = setup(
      audioImport as unknown as AnyPipeline,
      audioRow(),
    );
    const { item } = await service.enqueueImport('https://example.com/a.mp3', {
      rights,
    });
    expect(repo.setRightsIfMissing).toHaveBeenCalledWith(audioRow().id, rights);
    expect(item).toMatchObject({
      license: 'pd',
      credit: 'Musopen',
      sourcePageUrl: null,
    });
  });

  it('keeps the license a file already has', async () => {
    const { repo, service } = setup(
      audioImport as unknown as AnyPipeline,
      audioRow({ license: 'cc0' }),
    );
    const { item } = await service.enqueueImport('https://example.com/a.mp3', {
      rights,
    });
    expect(repo.setRightsIfMissing).not.toHaveBeenCalled();
    expect(item).toMatchObject({ license: 'cc0' });
  });

  it('records a book file license too', async () => {
    const { repo, service } = setup(
      documentImport as unknown as AnyPipeline,
      documentRow(),
    );
    await service.enqueueImport('https://example.com/a.epub', { rights });
    expect(repo.setRightsIfMissing).toHaveBeenCalledWith(
      documentRow().id,
      rights,
    );
  });

  it('refuses rights for a kind of file without license columns', async () => {
    const { service } = setup(
      NO_RIGHTS as unknown as AnyPipeline,
      documentRow(),
    );
    await expect(
      service.enqueueImport('https://example.com/a.pdf', { rights }),
    ).rejects.toThrow('no license columns');
  });
});
