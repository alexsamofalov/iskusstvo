import { UseGuards } from '@nestjs/common';
import {
  Args,
  ID,
  Int,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import { GraphQLError } from 'graphql';
import { AdminKeyGuard } from '../../common/admin-key.guard.js';
import { GqlThrottlerGuard } from '../../common/gql-throttler.guard.js';
import { PUBLIC_DISK } from '../../storage/storage.config.js';
import {
  ImagesService,
  InvalidUploadError,
  UploadNotReceivedError,
} from '../images.service.js';
import { InvalidImageUrlError } from '../url-normalize.js';
import { decodeCursor, encodeCursor, toImageModel } from './image.mapper.js';
import {
  CompleteImageUploadResult,
  CreateImageUploadInput,
  CreateImageUploadResult,
  ImageConnection,
  ImageModel,
  ImportImageResult,
} from './image.model.js';

const MAX_PAGE_SIZE = 100;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Resolver(() => ImageModel)
export class ImagesResolver {
  constructor(
    private readonly service: ImagesService,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
  ) {}

  @Query(() => ImageModel, { nullable: true })
  async image(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<ImageModel | null> {
    if (!UUID_RE.test(id)) return null;
    const row = await this.service.findById(id);
    return row ? toImageModel(row, this.publicDisk) : null;
  }

  @Query(() => ImageConnection)
  async images(
    @Args('first', { type: () => Int, defaultValue: 20 }) first: number,
    @Args('after', { type: () => String, nullable: true })
    after?: string | null,
  ): Promise<ImageConnection> {
    if (first < 1 || first > MAX_PAGE_SIZE)
      badInput(`first must be between 1 and ${MAX_PAGE_SIZE}`);
    const cursor = after ? decodeCursor(after) : undefined;
    if (after && !cursor) badInput('Invalid cursor');

    const { items, hasNextPage } = await this.service.listPage(first, cursor);
    const edges = items.map((row) => ({
      cursor: encodeCursor(row),
      node: toImageModel(row, this.publicDisk),
    }));
    return {
      edges,
      pageInfo: { hasNextPage, endCursor: edges.at(-1)?.cursor ?? null },
    };
  }

  @ResolveField(() => ImageModel, {
    nullable: true,
    description:
      'Set when this URL served the same bytes as another image (they share files)',
  })
  async duplicateOf(@Parent() image: ImageModel): Promise<ImageModel | null> {
    if (!image.duplicateOfId) return null;
    const row = await this.service.findById(image.duplicateOfId);
    return row ? toImageModel(row, this.publicDisk) : null;
  }

  @Mutation(() => ImportImageResult, {
    description:
      'Queue an image for import from its original URL (admin only, x-admin-key header)',
  })
  @UseGuards(AdminKeyGuard, GqlThrottlerGuard)
  async importImage(
    @Args('url') url: string,
    @Args('retryFailed', { nullable: true, defaultValue: false })
    retryFailed: boolean,
  ): Promise<ImportImageResult> {
    try {
      const result = await this.service.enqueueImport(url, { retryFailed });
      return { ...result, image: toImageModel(result.image, this.publicDisk) };
    } catch (error) {
      if (error instanceof InvalidImageUrlError) badInput(error.message);
      throw error;
    }
  }

  @Mutation(() => CreateImageUploadResult, {
    description:
      'Step 1 of uploading a file (admin only): returns a presigned URL to send the file to, ' +
      'straight to storage. Then call completeImageUpload.',
  })
  @UseGuards(AdminKeyGuard, GqlThrottlerGuard)
  async createImageUpload(
    @Args('input') input: CreateImageUploadInput,
  ): Promise<CreateImageUploadResult> {
    try {
      const { image, upload } = await this.service.createUpload(input);
      return {
        image: toImageModel(image, this.publicDisk),
        upload: {
          url: upload.url,
          method: upload.method,
          headers: Object.entries(upload.headers).map(([name, value]) => ({
            name,
            value,
          })),
          expiresAt: upload.expiresAt,
        },
      };
    } catch (error) {
      if (error instanceof InvalidUploadError) badInput(error.message);
      throw error;
    }
  }

  @Mutation(() => CompleteImageUploadResult, {
    nullable: true,
    description:
      'Step 2 of uploading a file (admin only): the file has been sent, queue its processing. ' +
      'Safe to repeat; also retries a failed upload. Returns null if the id is not an upload.',
  })
  @UseGuards(AdminKeyGuard, GqlThrottlerGuard)
  async completeImageUpload(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<CompleteImageUploadResult | null> {
    if (!UUID_RE.test(id)) return null;
    try {
      const result = await this.service.completeUpload(id);
      return result
        ? { ...result, image: toImageModel(result.image, this.publicDisk) }
        : null;
    } catch (error) {
      if (error instanceof UploadNotReceivedError) badInput(error.message);
      throw error;
    }
  }

  @Mutation(() => ImageModel, {
    nullable: true,
    description:
      'Re-run the pipeline for a ready image (admin only). Current URLs keep working until the new ' +
      'files are stored; new files get new URLs. Returns null if the image is not ready.',
  })
  @UseGuards(AdminKeyGuard, GqlThrottlerGuard)
  async reprocessImage(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<ImageModel | null> {
    if (!UUID_RE.test(id)) return null;
    const result = await this.service.reprocess(id);
    return result ? toImageModel(result.image, this.publicDisk) : null;
  }
}

/** totalCount lives on the connection type so the COUNT(*) only runs when it is selected. */
@Resolver(() => ImageConnection)
export class ImageConnectionResolver {
  constructor(private readonly service: ImagesService) {}

  @ResolveField(() => Int, {
    description:
      'Total number of images (costs a full count: select only when needed)',
  })
  totalCount(): Promise<number> {
    return this.service.count();
  }
}

function badInput(message: string): never {
  throw new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}
