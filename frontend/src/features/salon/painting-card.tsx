import Link from "next/link";
import { ArtistByline } from "@/components/artist-link";
import { FramedPicture } from "@/components/picture";
import { SectionHeader } from "@/components/section-header";
import { WorkActions } from "@/components/work-actions";
import type { SalonPaintingFragment } from "@/gql/graphql";
import { PlayButton } from "@/features/player/play-button";
import { byline, formatYears } from "@/lib/format";
import { excerpt } from "@/lib/text";
import { getPairing } from "@/features/artwork/artwork.data";
import { playerTrack } from "./tracks";

export async function PaintingCard({
  number,
  painting,
}: {
  number: number;
  painting: SalonPaintingFragment;
}) {
  const path = `/paintings/${painting.slug}`;
  const pairing = await getPairing(painting.slug);
  const music = playerTrack(pairing?.track);
  return (
    <article aria-label="Painting" className="flex flex-col gap-5">
      <SectionHeader number={number} label="Painting" note="pagesiq curators" />
      <div className="flex flex-wrap items-center gap-12">
        <Link
          href={path}
          aria-label={`Open ${painting.name}`}
          className="flex min-w-0 flex-[7_1_300px] justify-center rounded bg-well p-6 sm:p-14"
        >
          <div className="w-full max-w-[440px]">
            <FramedPicture image={painting.image} alt={painting.name} />
          </div>
        </Link>
        <div className="flex min-w-0 flex-[5_1_300px] flex-col gap-5">
          <div>
            <h2 className="font-display text-[44px] leading-[1.05] font-medium">
              <Link href={path}>{painting.name}</Link>
            </h2>
            <p className="mt-2.5 text-[15px] text-muted">
              <ArtistByline artist={painting.artists[0]} rest={[formatYears(painting.year), painting.medium]} />
            </p>
          </div>
          {painting.description && (
            <p className="border-l-2 border-ink pl-[18px] font-display text-[22px] leading-[1.45] text-ink-soft italic">
              {excerpt(painting.description, 2)}
            </p>
          )}
          {music && (
            <PlayButton
              track={music}
              iconSize={11}
              className="inline-flex items-center gap-2.5 self-start rounded-full border border-line-strong bg-surface py-1.5 pr-4 pl-1.5 text-left text-sm font-medium"
              iconClassName="flex size-8 flex-none items-center justify-center rounded-full bg-ink text-surface"
            >
              {byline(music.title, music.artist)}
            </PlayButton>
          )}
          <WorkActions
            title={painting.name}
            path={path}
            noun="painting"
            work={{ kind: "PAINTING", id: painting.id }}
            className="border-t border-line pt-3"
          />
        </div>
      </div>
    </article>
  );
}
