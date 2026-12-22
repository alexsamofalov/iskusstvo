import { UseGuards } from '@nestjs/common';
import { Args, Mutation, registerEnumType, Resolver } from '@nestjs/graphql';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import { GraphQLError } from 'graphql';
import { AdminKeyGuard } from '../common/admin-key.guard.js';
import { GqlThrottlerGuard } from '../common/gql-throttler.guard.js';
import type { ImageLicense as LicenseValue } from '../db/schema/index.js';
import { toImageModel } from '../images/graphql/image.mapper.js';
import {
  ImageLicense,
  ImportImageResult,
} from '../images/graphql/image.model.js';
import { PUBLIC_DISK } from '../storage/storage.config.js';
import { InvalidSourceUrlError } from '../uploads/url-normalize.js';
import {
  ImageAttachmentsService,
  ImageInUseError,
  UnknownTargetError,
  type AttachTarget,
} from './image-attachments.service.js';

export const AttachTargetKind = {
  ARTIST: 'artist',
  TRACK: 'track',
  ALBUM: 'album',
  BOOK: 'book',
  NOVEL: 'novel',
  POEM: 'poem',
} as const satisfies Record<Uppercase<AttachTarget>, AttachTarget>;

registerEnumType(AttachTargetKind, {
  name: 'AttachTarget',
  description: 'What an image is attached to',
  valuesMap: {
    ARTIST: {
      description: 'An artist (a composer, a painter): one more image',
    },
    TRACK: { description: 'A music track: its cover' },
    ALBUM: { description: 'A music album: its cover' },
    BOOK: { description: 'A book (an edition): its cover' },
    NOVEL: { description: 'A novel (the work): its picture' },
    POEM: { description: 'A poem: its picture' },
  },
});

@Resolver()
export class ImageAttachmentsResolver {
  constructor(
    private readonly attachments: ImageAttachmentsService,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
  ) {}

  @Mutation(() => ImportImageResult, {
    description:
      'Import an image from its URL and attach it to an artist, a track, an album, a book, ' +
      'a novel or a poem ' +
      '(admin only, x-admin-key header)',
  })
  @UseGuards(AdminKeyGuard, GqlThrottlerGuard)
  async attachImage(
    @Args('target', { type: () => AttachTargetKind }) target: AttachTarget,
    @Args('slug') slug: string,
    @Args('url') url: string,
    @Args('license', {
      type: () => ImageLicense,
      nullable: true,
      description: 'Only for an image from a free source',
    })
    license: LicenseValue | null,
    @Args('credit', { type: () => String, nullable: true })
    credit: string | null,
  ): Promise<ImportImageResult> {
    if (credit && !license) badInput('A credit needs a license');
    try {
      const result = await this.attachments.attach(
        target,
        slug,
        url,
        license ? { license, credit: credit ?? undefined } : undefined,
      );
      return { ...result, image: toImageModel(result.image, this.publicDisk) };
    } catch (error) {
      if (
        error instanceof InvalidSourceUrlError ||
        error instanceof UnknownTargetError ||
        error instanceof ImageInUseError
      )
        badInput(error.message);
      throw error;
    }
  }
}

function badInput(message: string): never {
  throw new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}
