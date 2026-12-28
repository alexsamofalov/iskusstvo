import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import type { SalonPaintingFragment } from "@/gql/graphql";
import { gql } from "@/lib/api";

const PaintingQuery = graphql(`
  query Painting($slug: String!) {
    painting(slug: $slug) {
      ...SalonPainting
      inventoryNumber
      dimensions {
        heightCm
        widthCm
      }
      museum {
        name
      }
      moods {
        slug
        name
      }
      styles {
        slug
        name
      }
      artists {
        slug
        birthYear
        deathYear
      }
    }
  }
`);

const PairingQuery = graphql(`
  query Pairing($painting: String!) {
    pairsWith(painting: $painting) {
      mood {
        slug
        name
      }
      track {
        ...SalonTrack
      }
      poem {
        slug
        title
        artists {
          name
        }
      }
    }
  }
`);

const RelatedQuery = graphql(`
  query RelatedPaintings($id: ID!, $first: Int!, $offset: Int!) {
    related(item: { kind: PAINTING, id: $id }, first: $first, offset: $offset) {
      item {
        ... on Painting {
          ...SalonPainting
        }
      }
    }
  }
`);

/** Related paintings a page shows at a time. */
export const RELATED_PAGE = 24;
/** As far as the API ranks related works. */
export const RELATED_END = 480;

/** Paintings most like one: by its painter first, then style, mood and subject. */
export async function getRelated(id: string, offset: number) {
  "use cache";
  cacheLife("hours");
  const { related } = await gql(RelatedQuery, { id, first: RELATED_PAGE, offset });
  return related.flatMap((r) => ("slug" in r.item ? [r.item as SalonPaintingFragment] : []));
}

export async function getPainting(slug: string) {
  "use cache";
  cacheLife("hours");
  return (await gql(PaintingQuery, { slug })).painting;
}

/** Music and a poem that go with a painting. */
export async function getPairing(painting: string) {
  "use cache";
  cacheLife("hours");
  return (await gql(PairingQuery, { painting })).pairsWith;
}
