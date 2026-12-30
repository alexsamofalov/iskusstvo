"use client";

import { useCallback } from "react";
import { InfiniteEnd, useInfinite } from "@/components/infinite";
import { Masonry } from "@/components/masonry";
import { PaintingTile, paintingHeight } from "@/features/gallery/gallery-wall";
import type { SalonPaintingFragment } from "@/gql/graphql";
import { moreRelated } from "./artwork.actions";

const slugOf = (p: SalonPaintingFragment) => p.slug;

/** Paintings like this one, in masonry columns, and more as the reader scrolls. */
export function RelatedWall({
  id,
  first,
  next,
}: {
  id: string;
  first: SalonPaintingFragment[];
  next: number | null;
}) {
  const load = useCallback((offset: number) => moreRelated(id, offset), [id]);
  const wall = useInfinite({ first, next, load, key: slugOf });
  return (
    <>
      <Masonry
        label="Related paintings"
        items={wall.items}
        height={paintingHeight}
        itemKey={slugOf}
        render={(p) => <PaintingTile painting={p} />}
      />
      <InfiniteEnd
        end={wall.end}
        state={wall.state}
        more={() => void wall.more()}
        done={wall.next === null}
        doneText=""
      />
    </>
  );
}
