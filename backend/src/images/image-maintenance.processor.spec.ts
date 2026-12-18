import type { Job, Queue } from 'bullmq';
import { configService } from '../../test/helpers/env.js';
import { ImageDownloader } from './image-downloader.js';
import {
  ImageMaintenanceProcessor,
  ImageMaintenanceScheduler,
} from './image-maintenance.processor.js';
import {
  RECOVER_STALE_JOB,
  RECOVER_STALE_SCHEDULER_ID,
} from './images.constants.js';
import type { ImagesService } from './images.service.js';
import * as safeDownloadModule from './safe-download.js';

describe('ImageMaintenanceProcessor', () => {
  it('re-queues stale imports and discards abandoned uploads', async () => {
    const images = {
      requeueStale: vi.fn().mockResolvedValue(4),
      discardAbandonedUploads: vi.fn().mockResolvedValue(2),
    };
    const processor = new ImageMaintenanceProcessor(
      images as unknown as ImagesService,
    );
    await expect(
      processor.process({ name: RECOVER_STALE_JOB } as Job),
    ).resolves.toEqual({ requeued: 4, discardedUploads: 2 });
  });

  it('rejects unknown job names', async () => {
    const processor = new ImageMaintenanceProcessor({} as ImagesService);
    await expect(
      processor.process({ name: 'something-else' } as Job),
    ).rejects.toThrow(/Unknown/);
  });
});

describe('ImageMaintenanceScheduler', () => {
  it('upserts one repeating scheduler with the configured interval', async () => {
    const queue = { upsertJobScheduler: vi.fn() };
    const scheduler = new ImageMaintenanceScheduler(
      queue as unknown as Queue,
      configService({ IMAGE_MAINTENANCE_EVERY_MS: '60000' }),
    );
    await scheduler.onApplicationBootstrap();
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      RECOVER_STALE_SCHEDULER_ID,
      { every: 60_000 },
      expect.objectContaining({ name: RECOVER_STALE_JOB }),
    );
  });
});

describe('ImageDownloader', () => {
  afterEach(() => vi.restoreAllMocks());

  it('passes limits from config to safeDownload', async () => {
    const spy = vi.spyOn(safeDownloadModule, 'safeDownload').mockResolvedValue({
      body: Buffer.alloc(0),
      contentType: 'image/png',
      finalUrl: 'u',
      sha256: '',
    });
    const downloader = new ImageDownloader(
      configService({
        IMAGE_IMPORT_MAX_BYTES: '1000',
        IMAGE_IMPORT_TIMEOUT_MS: '5000',
        IMAGE_IMPORT_MAX_REDIRECTS: '1',
        IMAGE_IMPORT_USER_AGENT: 'ua/1',
        IMAGE_IMPORT_ALLOW_PRIVATE_HOSTS: 'true',
      }),
    );
    await downloader.download('https://example.com/a.png');
    expect(spy).toHaveBeenCalledWith('https://example.com/a.png', {
      maxBytes: 1000,
      timeoutMs: 5000,
      maxRedirects: 1,
      userAgent: 'ua/1',
      allowPrivateHosts: true,
    });
  });
});
