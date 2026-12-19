import { Injectable } from '@nestjs/common';
import { OnOutboxMessage, type OutboxHandlerContext } from '@nestjs/outbox';
import { context, propagation } from '@opentelemetry/api';
import {
  DOCUMENT_IMPORT_REQUESTED,
  type DocumentImportJobData,
} from './document.constants.js';
import { DocumentService } from './document.service.js';

/**
 * Delivers committed "document import requested" outbox messages to the BullMQ queue.
 * A repeat delivery is harmless (deduplicated job, ready rows skipped), so no inbox table.
 */
@Injectable()
export class DocumentImportRequestedHandler {
  constructor(private readonly document: DocumentService) {}

  @OnOutboxMessage(DOCUMENT_IMPORT_REQUESTED, {
    consumer: 'document-import-queue',
    inbox: false,
  })
  async enqueue(
    { documentId }: Pick<DocumentImportJobData, 'documentId'>,
    ctx?: Pick<OutboxHandlerContext, 'message'>,
  ): Promise<void> {
    const parent = propagation.extract(
      context.active(),
      ctx?.message.headers ?? {},
    );
    await context.with(parent, () => this.document.queueImport(documentId));
  }
}
