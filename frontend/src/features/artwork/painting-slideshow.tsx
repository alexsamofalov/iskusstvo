"use client";

import { useCallback, type ReactNode } from "react";
import { SlideshowButton } from "@/components/slideshow";
import { paintingSlide } from "@/features/gallery/painting-slide";
import type { SalonPaintingFragment } from "@/gql/graphql";
import { moreRelated } from "./artwork.actions";

/** A slideshow of this painting, then the paintings most like it. */
export function PaintingSlideshow({
  painting,
  className,
  children,
  title,
}: {
  painting: SalonPaintingFragment;
  className?: string;
  /** The button's face: a play mark and "Slideshow" unless given. */
  children?: ReactNode;
  /** The button's name, for a face with no words. */
  title?: string;
}) {
  const load = useCallback((offset: number) => moreRelated(painting.id, offset), [painting.id]);
  return (
    <SlideshowButton
      first={[painting]}
      next={0}
      load={load}
      slide={paintingSlide}
      label="Slideshow: this painting and paintings like it"
      title={title}
      className={className}
    >
      {children ?? (
        <>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 5v14l12-7z" />
          </svg>
          Slideshow
        </>
      )}
    </SlideshowButton>
  );
}
