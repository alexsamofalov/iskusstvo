import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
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
