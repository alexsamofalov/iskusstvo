import { Inject, UseGuards } from '@nestjs/common';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import { AdminKeyGuard } from '../../common/admin-key.guard.js';
import { GqlThrottlerGuard } from '../../common/gql-throttler.guard.js';
import { badInput } from '../../catalog/shared/graphql/catalog.args.js';
import { InvalidSourceUrlError } from '../../uploads/url-normalize.js';
import { PUBLIC_DISK } from '../../storage/storage.config.js';
import { AudioService } from '../audio.definition.js';
import { toAudioModel } from './audio.mapper.js';
import { AudioModel, ImportAudioResult } from './audio.model.js';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Resolver(() => AudioModel)
export class AudioResolver {
  constructor(
    @Inject(AudioService) private readonly service: AudioService,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
  ) {}

  @Query(() => AudioModel, { nullable: true })
  async audio(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<AudioModel | null> {
    if (!UUID_RE.test(id)) return null;
    const row = await this.service.findById(id);
    return row ? toAudioModel(row, this.publicDisk) : null;
  }

  @Mutation(() => ImportAudioResult, {
    description:
      'Queue an mp3 for import from its URL, or from the bucket’s raw/ area (admin only, x-admin-key header)',
  })
  @UseGuards(AdminKeyGuard, GqlThrottlerGuard)
  async importAudio(
    @Args('url') url: string,
    @Args('retryFailed', { nullable: true, defaultValue: false })
    retryFailed: boolean,
  ): Promise<ImportAudioResult> {
    try {
      const result = await this.service.enqueueImport(url, { retryFailed });
      return {
        created: result.created,
        queued: result.queued,
        audio: toAudioModel(result.item, this.publicDisk),
      };
    } catch (error) {
      if (error instanceof InvalidSourceUrlError) badInput(error.message);
      throw error;
    }
  }
}
