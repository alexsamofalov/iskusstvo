import { Injectable } from '@nestjs/common';
import { OnOutboxMessage, type OutboxHandlerContext } from '@nestjs/outbox';
import { context, propagation } from '@opentelemetry/api';
import {
  IMAGE_IMPORT_REQUESTED,
  type ImageImportJobData,
} from './images.constants.js';
import { ImagesService } from './images.service.js';

/**
 * Delivers committed "import requested" outbox messages to the BullMQ queue.
 * If Redis is unreachable, this throws and the relay retries with backoff.
 *
 * `inbox: false`: no extra bookkeeping table is needed, because a repeat delivery is harmless —
 * BullMQ deduplication ignores it while the job is unfinished, and the processor skips
 * images that are already ready.
 */
@Injectable()
export class ImageImportRequestedHandler {
  constructor(private readonly images: ImagesService) {}

  @OnOutboxMessage(IMAGE_IMPORT_REQUESTED, {
    consumer: 'image-import-queue',
    inbox: false,
  })
  async enqueue(
    { imageId }: Pick<ImageImportJobData, 'imageId'>,
    ctx?: Pick<OutboxHandlerContext, 'message'>,
  ): Promise<void> {
    // Continue the trace of the request that asked for the import (see requestImport).
    const parent = propagation.extract(
      context.active(),
      ctx?.message.headers ?? {},
    );
    await context.with(parent, () => this.images.queueImport(imageId));
  }
}
