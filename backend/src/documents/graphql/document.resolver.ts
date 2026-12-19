import { Inject, UseGuards } from '@nestjs/common';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import { AdminKeyGuard } from '../../common/admin-key.guard.js';
import { GqlThrottlerGuard } from '../../common/gql-throttler.guard.js';
import { badInput } from '../../catalog/shared/graphql/catalog.args.js';
import { InvalidSourceUrlError } from '../../uploads/url-normalize.js';
import { PUBLIC_DISK } from '../../storage/storage.config.js';
import { DocumentService } from '../document.definition.js';
import { toDocumentModel } from './document.mapper.js';
import { DocumentModel, ImportDocumentResult } from './document.model.js';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Resolver(() => DocumentModel)
export class DocumentResolver {
  constructor(
    @Inject(DocumentService) private readonly service: DocumentService,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
  ) {}

  @Query(() => DocumentModel, { nullable: true })
  async document(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<DocumentModel | null> {
    if (!UUID_RE.test(id)) return null;
    const row = await this.service.findById(id);
    return row ? toDocumentModel(row, this.publicDisk) : null;
  }

  @Mutation(() => ImportDocumentResult, {
    description:
      'Queue a book file (pdf or epub) for import from its URL, or from the bucket’s raw/ area (admin only, x-admin-key header)',
  })
  @UseGuards(AdminKeyGuard, GqlThrottlerGuard)
  async importDocument(
    @Args('url') url: string,
    @Args('retryFailed', { nullable: true, defaultValue: false })
    retryFailed: boolean,
  ): Promise<ImportDocumentResult> {
    try {
      const result = await this.service.enqueueImport(url, { retryFailed });
      return {
        created: result.created,
        queued: result.queued,
        document: toDocumentModel(result.item, this.publicDisk),
      };
    } catch (error) {
      if (error instanceof InvalidSourceUrlError) badInput(error.message);
      throw error;
    }
  }
}
