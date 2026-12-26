import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import { gql } from "@/lib/api";

const ListeningQuery = graphql(`
  query Listening($mood: String, $composer: String) {
    listening(mood: $mood, composer: $composer, first: 40) {
      total
      composers {
        tracks
        artist {
          slug
          name
          images {
            dominantColor
            urls {
              desktopThumb
            }
          }
        }
      }
      moods {
        tracks
        mood {
          slug
          name
        }
      }
      tracks {
        ...SalonTrack
      }
    }
  }
`);

const PaintingForQuery = graphql(`
  query PaintingFor($track: String!) {
    paintingFor(track: $track) {
      slug
      name
      artists {
        name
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
  }
`);

export async function getListening(mood: string | undefined, composer: string | undefined) {
  "use cache";
  cacheLife("hours");
  return (await gql(ListeningQuery, { mood: mood ?? null, composer: composer ?? null }))
    .listening;
}

export async function getPaintingFor(track: string) {
  "use cache";
  cacheLife("hours");
  return (await gql(PaintingForQuery, { track })).paintingFor;
}
