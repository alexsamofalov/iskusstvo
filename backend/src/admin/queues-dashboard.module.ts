import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { BullBoardModule } from '@bull-board/nestjs';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { adminAuthMiddleware } from '../common/admin-key.guard.js';
import type { Env } from '../config/env.js';
import {
  IMAGE_IMPORT_QUEUE,
  IMAGE_MAINTENANCE_QUEUE,
} from '../images/images.constants.js';
import { ImagesModule } from '../images/images.module.js';
import { AUDIO_IMPORT_QUEUE } from '../audio/audio.constants.js';
import { AudioModule } from '../audio/audio.module.js';
import { DOCUMENT_IMPORT_QUEUE } from '../documents/document.constants.js';
import { PAINTING_SCRAPE_QUEUE } from '../scraping/scraping.constants.js';
import { ScrapingModule } from '../scraping/scraping.module.js';
import { DocumentModule } from '../documents/document.module.js';

export const QUEUES_DASHBOARD_ROUTE = '/admin/queues';

/**
 * Bull Board: browse, retry and clean jobs at https://api.iskusstvo.test/admin/queues.
 * Protected by the admin key (browser: HTTP Basic, any user name, the key as password).
 */
@Module({
  imports: [
    ImagesModule,
    AudioModule,
    DocumentModule,
    ScrapingModule,
    BullBoardModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        route: QUEUES_DASHBOARD_ROUTE,
        adapter: ExpressAdapter,
        middleware: adminAuthMiddleware(
          config.get('ADMIN_API_KEY', { infer: true }),
        ),
        boardOptions: { uiConfig: { boardTitle: 'iskusstvo' } },
      }),
    }),
    BullBoardModule.forFeature(
      { name: IMAGE_IMPORT_QUEUE, adapter: BullMQAdapter },
      { name: AUDIO_IMPORT_QUEUE, adapter: BullMQAdapter },
      { name: DOCUMENT_IMPORT_QUEUE, adapter: BullMQAdapter },
      { name: PAINTING_SCRAPE_QUEUE, adapter: BullMQAdapter },
      {
        name: IMAGE_MAINTENANCE_QUEUE,
        adapter: BullMQAdapter,
        options: { readOnlyMode: true },
      },
    ),
  ],
})
export class QueuesDashboardModule {}
