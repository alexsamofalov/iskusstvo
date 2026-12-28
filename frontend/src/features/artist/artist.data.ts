import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import { gql } from "@/lib/api";

const ArtistQuery = graphql(`
  query ArtistPage($slug: String!) {
    artist(slug: $slug) {
      id
      slug
      name
      birthYear
      deathYear
      biography
      professions {
        slug
        name
      }
      images {
        dominantColor
        ratio
        urls {
          desktopThumb
          image
        }
      }
      paintings {
        slug
        name
        medium
        year {
          from
          to
          circa
        }
        image {
          dominantColor
          ratio
          urls {
            desktopThumb
            image
          }
        }
      }
      musicTracks {
        ...SalonTrack
      }
      poems {
        ...SalonPoem
      }
      novels {
        slug
        title
        year {
          from
          to
          circa
        }
        books(language: "en") {
          book {
            slug
            file {
              format
              status
            }
          }
        }
      }
    }
  }
`);

export async function getArtist(slug: string) {
  "use cache";
  cacheLife("hours");
  return (await gql(ArtistQuery, { slug })).artist;
}
