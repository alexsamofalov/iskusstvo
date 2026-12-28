import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import { gql } from "@/lib/api";

const SalonQuery = graphql(`
  query Salon($mood: String) {
    salon(mood: $mood) {
      date
      mood {
        slug
        name
      }
      painting {
        ...SalonPainting
      }
      track {
        ...SalonTrack
      }
      poem {
        ...SalonPoem
      }
      novel {
        id
        slug
        title
        description
        year {
          from
          to
          circa
        }
        artists {
          slug
          name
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
      dialogue {
        ...SalonPainting
      }
      set {
        painting {
          ...SalonPainting
        }
        track {
          ...SalonTrack
        }
        poem {
          ...SalonPoem
        }
      }
    }
    moods {
      slug
      name
    }
  }
`);


/** Today's salon: the same all day, so it's cached for an hour at a time. */
export async function getSalon(mood: string | undefined) {
  "use cache";
  cacheLife("hours");
  return gql(SalonQuery, { mood: mood ?? null });
}
