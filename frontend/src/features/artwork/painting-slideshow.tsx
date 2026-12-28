"use client";

import { useCallback } from "react";
import { SlideshowButton } from "@/components/slideshow";
import { paintingSlide } from "@/features/gallery/painting-slide";
import type { SalonPaintingFragment } from "@/gql/graphql";
import { moreRelated } from "./artwork.actions";

/** A slideshow of this painting, then the paintings most like it. */
export function PaintingSlideshow({
  painting,
  className,
}: {
  painting: SalonPaintingFragment;
  className?: string;
}) {
  const load = useCallback((offset: number) => moreRelated(painting.id, offset), [painting.id]);
  return (
    <SlideshowButton
      first={[painting]}
      next={0}
      load={load}
      slide={paintingSlide}
      label="Slideshow: this painting and paintings like it"
      className={className}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M7 5v14l12-7z" />
      </svg>
      Slideshow
    </SlideshowButton>
  );
}
