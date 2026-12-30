import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import { gql } from "@/lib/api";

export const PAGE_SIZE = 24;

const GalleryQuery = graphql(`
  query Gallery($mood: String, $style: String, $first: Int!, $offset: Int!) {
    gallery(mood: $mood, style: $style, first: $first, offset: $offset) {
      total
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

export async function getGallery(mood: string | undefined, style: string | undefined, page: number) {
  "use cache";
  cacheLife("hours");
  return (
    await gql(GalleryQuery, {
      mood: mood ?? null,
      style: style ?? null,
      first: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    })
  ).gallery;
}
