import type { Slide } from "@/components/slideshow";
import type { SalonPaintingFragment } from "@/gql/graphql";
import { byline, formatYears } from "@/lib/format";

/** A painting as a slideshow shows it: the full image, its name, painter and years. */
export function paintingSlide(p: SalonPaintingFragment): Slide {
  return {
    key: p.slug,
    src: p.image?.urls.image ?? p.image?.urls.desktopThumb,
    alt: p.name,
    title: p.name,
    sub: byline(p.artists[0]?.name, formatYears(p.year)),
    href: `/paintings/${p.slug}`,
    color: p.image?.dominantColor,
  };
}
