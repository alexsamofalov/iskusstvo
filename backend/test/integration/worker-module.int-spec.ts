import { Test } from '@nestjs/testing';
import { LiteratureScrapeProcessor } from '../../src/scraping/literature/literature-scrape.processor.js';
import { WorkerModule } from '../../src/worker.module.js';

// The worker process's module, resolved: a provider one of its processors needs but no
// module exports fails here, not when the worker starts.
describe('worker module', () => {
  it('resolves every provider of the worker process', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule],
    }).compile();
    expect(moduleRef.get(LiteratureScrapeProcessor)).toBeDefined();
    await moduleRef.close();
  });
});
