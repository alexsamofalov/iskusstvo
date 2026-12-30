import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import { gql } from "@/lib/api";
import type { Filter } from "./links";

export const PAGE_SIZE = 24;

const GalleryQuery = graphql(`
  query Gallery(
    $mood: String
    $style: String
    $country: String
    $century: Int
    $first: Int!
    $offset: Int!
  ) {
    gallery(
      mood: $mood
      style: $style
      country: $country
      century: $century
      first: $first
      offset: $offset
    ) {
      total
      countries {
        works
        term {
          slug
          name
        }
      }
      centuries {
        century
        works
      }
      featured {
        ...SalonPainting
      }
      paintings {
        ...SalonPainting
      }
      moods {
        works
        term {
          slug
          name
        }
      }
      styles {
        works
        term {
          slug
          name
        }
      }
    }
  }
`);

export async function getGallery(filter: Filter, page: number) {
  "use cache";
  cacheLife("hours");
  return (
    await gql(GalleryQuery, {
      mood: filter.mood ?? null,
      style: filter.style ?? null,
      country: filter.country ?? null,
      century: filter.century ?? null,
      first: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    })
  ).gallery;
}
