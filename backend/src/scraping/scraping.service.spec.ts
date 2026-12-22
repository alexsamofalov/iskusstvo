import type { FlowProducer, Queue } from 'bullmq';
import type { RankedPainter } from './painters/painter-ranking.js';
import type { PaintersRepository } from './painters.repository.js';
import type { PaintingSource } from './painting-source.js';
import { ScrapingService } from './scraping.service.js';

function setup() {
  const queue = { addBulk: vi.fn(), getJobCounts: vi.fn() };
  const painterQueue = { getJobCounts: vi.fn() };
  const flow = { add: vi.fn() };
  const painters = { painterIds: vi.fn().mockResolvedValue(['a1', 'a2']) };
  const service = new ScrapingService(
    [{ id: 'met' }, { id: 'artic' }] as PaintingSource[],
    painters as unknown as PaintersRepository,
    queue as unknown as Queue,
    painterQueue as unknown as Queue,
    flow as unknown as FlowProducer,
  );
  return { service, queue, painterQueue, flow, painters };
}

const painter = (i: number) =>
  ({ qid: `Q${i}`, rank: i, sitelinks: 100 - i }) as RankedPainter;

describe('ScrapingService', () => {
  it('queues painters in batches of 50 under one relations job', async () => {
    const { service, flow } = setup();
    const list = Array.from({ length: 120 }, (_, i) => painter(i + 1));
    await expect(service.queuePainters(list)).resolves.toBe(3);
    const tree = flow.add.mock.calls[0]![0];
    expect(tree).toMatchObject({
      name: 'relations',
      opts: { jobId: 'relations_r0_120_Q1' },
    });
    expect(tree.data.qids).toHaveLength(120);
    expect(tree.children).toHaveLength(3);
    expect(tree.children[2]).toMatchObject({
      name: 'batch',
      opts: {
        jobId: 'batch_r0_2_20_Q101_Q120',
        ignoreDependencyOnFailure: true,
      },
    });
    expect(tree.children[0].data.painters[0]).toEqual({
      qid: 'Q1',
      rank: 1,
      popularity: 99,
    });
  });

  it('gives a batch of a shorter list that starts the same another id', async () => {
    const { service, flow } = setup();
    const top = (n: number) =>
      Array.from({ length: n }, (_, i) => painter(i + 1));
    await service.queuePainters(top(6));
    await service.queuePainters(top(100));
    const ids = flow.add.mock.calls.map((c) => c[0].children[0].opts.jobId);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it('gives a forced run new job ids', async () => {
    const { service, flow } = setup();
    await service.queuePainters([painter(1)], true);
    expect(flow.add.mock.calls[0]![0].opts.jobId).not.toContain('_r0_');
  });

  it('queues a first page per painter and source', async () => {
    const { service, queue, painters } = setup();
    await expect(
      service.queuePaintings({ perPainter: 5, top: 2 }),
    ).resolves.toBe(4);
    expect(painters.painterIds).toHaveBeenCalledWith(undefined, 2);
    expect(queue.addBulk.mock.calls[0]![0][0]).toMatchObject({
      name: 'page',
      data: { source: 'met', artistId: 'a1', remaining: 5 },
    });
  });

  it('refuses an unknown source and queues nothing without painters', async () => {
    const { service, queue, painters } = setup();
    await expect(
      service.queuePaintings({ perPainter: 1, sources: ['x'] }),
    ).rejects.toThrow('Unknown source(s): x; known: met, artic');
    painters.painterIds.mockResolvedValue([]);
    await expect(
      service.queuePaintings({ perPainter: 1, sources: ['met'], force: true }),
    ).resolves.toBe(0);
    expect(queue.addBulk).not.toHaveBeenCalled();
  });

  it('waits until the painter queue has no work left, children included', async () => {
    const { service, painterQueue } = setup();
    painterQueue.getJobCounts
      .mockResolvedValueOnce({ 'waiting-children': 1 })
      .mockResolvedValueOnce({ completed: 3 });
    const seen: Record<string, number>[] = [];
    await service.waitForIdle((c) => seen.push(c), 1, 'painters');
    expect(seen).toEqual([{ 'waiting-children': 1 }, { completed: 3 }]);
  });
});
