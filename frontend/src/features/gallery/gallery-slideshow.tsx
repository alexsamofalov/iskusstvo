"use client";

import { useCallback } from "react";
import { SlideshowButton } from "@/components/slideshow";
import type { SalonPaintingFragment } from "@/gql/graphql";
import { moreGallery } from "./gallery.actions";
import type { Choice } from "./links";
import { paintingSlide } from "./painting-slide";

/** A slideshow of the gallery's paintings for this choice, from the page shown on. */
export function GallerySlideshow({
  choice,
  first,
  next,
  className,
}: {
  choice: Choice;
  first: SalonPaintingFragment[];
  next: number | null;
  className?: string;
}) {
  const { mood, style, country, century, artist, q } = choice;
  const load = useCallback(
    (page: number) => moreGallery({ mood, style, country, century, artist, q }, page),
    [mood, style, country, century, artist, q],
  );
  return (
    <SlideshowButton first={first} next={next} load={load} slide={paintingSlide} className={className}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M7 5v14l12-7z" />
      </svg>
      Slideshow
    </SlideshowButton>
  );
}
