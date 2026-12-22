import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../db/db.module.js';
import {
  artistImages,
  artists,
  books,
  musicAlbums,
  musicTracks,
  novels,
  poems,
} from '../db/schema/index.js';
import type { ImageRights } from '../images/images.repository.js';
import { ImagesService, type EnqueueResult } from '../images/images.service.js';

/**
 * What an image can be attached to: an artist (a composer's or painter's portrait), or as the
 * one picture of a music track, an album, a book (its cover), a novel or a poem.
 */
export const ATTACH_TARGETS = [
  'artist',
  'track',
  'album',
  'book',
  'novel',
  'poem',
] as const;
export type AttachTarget = (typeof ATTACH_TARGETS)[number];

/** The targets that have one picture (an image_id column), by their table. */
const ONE_PICTURE = {
  track: musicTracks,
  album: musicAlbums,
  book: books,
  novel: novels,
  poem: poems,
};
type OnePictureTable = typeof musicTracks;
const tableOf = (target: Exclude<AttachTarget, 'artist'>) =>
  ONE_PICTURE[target] as OnePictureTable;

/** Nothing of that kind has this slug. */
export class UnknownTargetError extends Error {
  constructor(target: AttachTarget, slug: string) {
    super(`No ${target} with the slug "${slug}"`);
    this.name = 'UnknownTargetError';
  }
}

/** The image already belongs to another artist (an image is one artist's). */
export class ImageInUseError extends Error {
  constructor(url: string) {
    super(`The image ${url} is already another artist's`);
    this.name = 'ImageInUseError';
  }
}

/**
 * Attaches an image by its URL: imported like any image (deduplicated, processed by the
 * worker), then linked. An artist gains it after their other images; a track, an album, a book,
 * a novel or a poem gets it as its picture, replacing the one it had.
 */
@Injectable()
export class ImageAttachmentsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly images: ImagesService,
  ) {}

  /**
   * @param rights the image's license, when it comes from a free source; none for a file
   *   the person may use themselves
   * @throws UnknownTargetError, ImageInUseError, InvalidSourceUrlError
   */
  async attach(
    target: AttachTarget,
    slug: string,
    url: string,
    rights?: ImageRights,
  ): Promise<EnqueueResult> {
    const ownerId = await this.findTarget(target, slug);
    if (!ownerId) throw new UnknownTargetError(target, slug);
    const result = await this.images.enqueueImport(url, { rights });
    const imageId = result.image.id;
    if (target === 'artist') await this.addArtistImage(ownerId, imageId, url);
    else {
      const table = tableOf(target);
      await this.db.update(table).set({ imageId }).where(eq(table.id, ownerId));
    }
    return result;
  }

  private async findTarget(
    target: AttachTarget,
    slug: string,
  ): Promise<string | undefined> {
    const table = target === 'artist' ? artists : tableOf(target);
    const [row] = await this.db
      .select({ id: table.id })
      .from(table)
      .where(eq(table.slug, slug));
    return row?.id;
  }

  private async addArtistImage(
    artistId: string,
    imageId: string,
    url: string,
  ): Promise<void> {
    await this.db
      .insert(artistImages)
      .values({
        artistId,
        imageId,
        position: sql`(SELECT coalesce(max(${artistImages.position}) + 1, 0) FROM ${artistImages} WHERE ${artistImages.artistId} = ${artistId})`,
      })
      .onConflictDoNothing();
    const [linked] = await this.db
      .select({ imageId: artistImages.imageId })
      .from(artistImages)
      .where(
        and(
          eq(artistImages.artistId, artistId),
          eq(artistImages.imageId, imageId),
        ),
      );
    if (!linked) throw new ImageInUseError(url);
  }
}
