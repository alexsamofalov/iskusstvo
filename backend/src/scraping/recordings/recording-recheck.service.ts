import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { AudioService } from '../../audio/audio.definition.js';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import {
  musicAlbums,
  musicAlbumSources,
  musicTrackArtists,
  musicTracks,
} from '../../db/schema/index.js';
import { PaintersRepository } from '../painters.repository.js';
import type { ComposerRef } from './recording-source.js';
import { ArchiveSource } from './sources/archive.source.js';
import { namesakesOf, namesTheComposer } from './sources/composer-match.js';

type Ranked = Awaited<ReturnType<PaintersRepository['rankedPeople']>>[number];

export interface RecheckOptions {
  /** Change the catalog; without it, only report. */
  apply?: boolean;
  onProgress?: (done: number, total: number) => void;
}

export interface RecheckReport {
  checked: number;
  kept: number;
  /** Albums moved to the namesake whose music they hold. */
  recredited: { album: string; from: string; to: string }[];
  /** Albums that hold no composer's music on the list: gone with their tracks and mp3s. */
  removed: { album: string; composer: string; tracks: number }[];
  /** Items the Archive didn't answer for: left as they are. */
  unreachable: string[];
}

/**
 * Checks Internet Archive albums already in the catalog against the rule new ones pass
 * (namesTheComposer), reading each item again: an album of a namesake's music is credited to
 * the namesake, one of nobody's on the list is deleted with its tracks and their mp3s. The
 * album's cover image stays among the uploads.
 */
@Injectable()
export class RecordingRecheckService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly people: PaintersRepository,
    private readonly archive: ArchiveSource,
    @Inject(AudioService) private readonly audio: AudioService,
  ) {}

  async recheckArchive(options: RecheckOptions = {}): Promise<RecheckReport> {
    const ranked = await this.people.rankedPeople('composers');
    const byId = new Map(ranked.map((r) => [r.artistId, r]));
    const albums = await this.db
      .select({
        id: musicAlbums.id,
        slug: musicAlbums.slug,
        identifier: musicAlbumSources.externalId,
      })
      .from(musicAlbumSources)
      .innerJoin(musicAlbums, eq(musicAlbums.id, musicAlbumSources.ownerId))
      .where(eq(musicAlbumSources.source, 'archive'))
      .orderBy(musicAlbums.slug);
    const report: RecheckReport = {
      checked: 0,
      kept: 0,
      recredited: [],
      removed: [],
      unreachable: [],
    };

    for (const [i, album] of albums.entries()) {
      options.onProgress?.(i, albums.length);
      const tracks = await this.db
        .select({
          id: musicTracks.id,
          slug: musicTracks.slug,
          audioId: musicTracks.audioId,
          artistId: musicTrackArtists.artistId,
        })
        .from(musicTracks)
        .innerJoin(
          musicTrackArtists,
          eq(musicTrackArtists.workId, musicTracks.id),
        )
        .where(eq(musicTracks.albumId, album.id));
      const composer = byId.get(tracks[0]?.artistId ?? '');
      if (!composer) continue; // no track, or not a ranked composer's: not ours to judge
      let text: string | undefined;
      try {
        text = await this.archive.itemText(album.identifier);
      } catch {
        text = undefined;
      }
      if (!text) {
        report.unreachable.push(album.slug);
        continue;
      }
      report.checked++;

      const winner = [composer, ...this.namesakes(composer, ranked)].find((c) =>
        namesTheComposer(text, this.ref(c, ranked)),
      );
      if (winner?.artistId === composer.artistId) {
        report.kept++;
      } else if (winner) {
        report.recredited.push({
          album: album.slug,
          from: slugOf(composer),
          to: slugOf(winner),
        });
        if (options.apply) await this.recredit(tracks, composer, winner);
      } else {
        report.removed.push({
          album: album.slug,
          composer: slugOf(composer),
          tracks: tracks.length,
        });
        if (options.apply) await this.remove(album.id, tracks);
      }
    }
    options.onProgress?.(albums.length, albums.length);
    return report;
  }

  private namesakes(composer: Ranked, ranked: Ranked[]): Ranked[] {
    const ids = new Set(namesakesOf(composer, ranked)?.map((n) => n.artistId));
    return ranked.filter((r) => ids.has(r.artistId));
  }

  private ref(c: Ranked, ranked: Ranked[]): ComposerRef {
    return {
      artistId: c.artistId,
      slug: slugOf(c),
      wikidataId: null,
      names: c.names,
      birthYear: null,
      deathYear: null,
      sourceIds: {},
      rank: c.rank,
      namesakes: namesakesOf(c, ranked),
    };
  }

  /** The credit moves; a slug ending in the old composer's ends in the new one's, if free. */
  private async recredit(
    tracks: { id: string; slug: string }[],
    from: Ranked,
    to: Ranked,
  ): Promise<void> {
    const ids = tracks.map((t) => t.id);
    await this.db
      .update(musicTrackArtists)
      .set({ artistId: to.artistId })
      .where(
        and(
          inArray(musicTrackArtists.workId, ids),
          eq(musicTrackArtists.artistId, from.artistId),
        ),
      );
    const suffix = `-${slugOf(from)}`;
    for (const track of tracks) {
      if (!track.slug.endsWith(suffix)) continue;
      const slug = track.slug.slice(0, -suffix.length) + `-${slugOf(to)}`;
      try {
        await this.db
          .update(musicTracks)
          .set({ slug })
          .where(eq(musicTracks.id, track.id));
      } catch {
        // taken: the old slug stays, the track is still found by id
      }
    }
  }

  private async remove(
    albumId: string,
    tracks: { id: string; audioId: string | null }[],
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(musicTracks).where(
        inArray(
          musicTracks.id,
          tracks.map((t) => t.id),
        ),
      );
      await tx.delete(musicAlbums).where(eq(musicAlbums.id, albumId));
    });
    await this.audio.remove(
      tracks.map((t) => t.audioId).filter((id): id is string => !!id),
    );
  }
}

const slugOf = (c: Ranked): string => c.slug;
