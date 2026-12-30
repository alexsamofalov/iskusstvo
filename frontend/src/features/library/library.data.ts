import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import { gql } from "@/lib/api";

const LibraryQuery = graphql(`
  query Library($mood: String, $first: Int!) {
    library(mood: $mood, first: $first) {
      novelTotal
      poemTotal
      moods {
        works
        mood {
          slug
          name
        }
      }
      novels {
        slug
        title
        year {
          from
          to
          circa
        }
        artists {
          name
        }
        image {
          dominantColor
          ratio
          urls {
            desktopThumb
          }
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
      poems {
        ...SalonPoem
      }
    }
  }
`);

export async function getLibrary(mood: string | undefined, first: number) {
  "use cache";
  cacheLife("hours");
  return (await gql(LibraryQuery, { mood: mood ?? null, first })).library;
}
