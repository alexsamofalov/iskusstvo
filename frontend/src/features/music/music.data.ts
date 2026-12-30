import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import { gql } from "@/lib/api";

const ListeningQuery = graphql(`
  query Listening($mood: String, $composer: String, $country: String, $century: Int) {
    listening(mood: $mood, composer: $composer, country: $country, century: $century, first: 40) {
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

/** What the music page shows: by mood, composer, country and century. */
export interface MusicChoice {
  mood?: string;
  composer?: string;
  country?: string;
  century?: number;
}

export async function getListening(choice: MusicChoice) {
  "use cache";
  cacheLife("hours");
  return (
    await gql(ListeningQuery, {
      mood: choice.mood ?? null,
      composer: choice.composer ?? null,
      country: choice.country ?? null,
      century: choice.century ?? null,
    })
  ).listening;
}

export async function getPaintingFor(track: string) {
  "use cache";
  cacheLife("hours");
  return (await gql(PaintingForQuery, { track })).paintingFor;
}
