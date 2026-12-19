import { Injectable } from '@nestjs/common';
import { OnOutboxMessage, type OutboxHandlerContext } from '@nestjs/outbox';
import { context, propagation } from '@opentelemetry/api';
import {
  AUDIO_IMPORT_REQUESTED,
  type AudioImportJobData,
} from './audio.constants.js';
import { AudioService } from './audio.service.js';

/**
 * Delivers committed "audio import requested" outbox messages to the BullMQ queue.
 * A repeat delivery is harmless (deduplicated job, ready rows skipped), so no inbox table.
 */
@Injectable()
export class AudioImportRequestedHandler {
  constructor(private readonly audio: AudioService) {}

  @OnOutboxMessage(AUDIO_IMPORT_REQUESTED, {
    consumer: 'audio-import-queue',
    inbox: false,
  })
  async enqueue(
    { audioId }: Pick<AudioImportJobData, 'audioId'>,
    ctx?: Pick<OutboxHandlerContext, 'message'>,
  ): Promise<void> {
    const parent = propagation.extract(
      context.active(),
      ctx?.message.headers ?? {},
    );
    await context.with(parent, () => this.audio.queueImport(audioId));
  }
}
