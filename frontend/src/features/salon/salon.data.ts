import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import type { ReadingLength } from "@/gql/graphql";
import { gql } from "@/lib/api";

const SalonQuery = graphql(`
  query Salon($mood: String, $length: ReadingLength) {
    salon(mood: $mood, length: $length) {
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
        ...SalonNovel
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


/** Today's salon (its novel as long to read as `length`): the same all day, cached an hour at a time. */
export async function getSalon(mood: string | undefined, length?: ReadingLength) {
  "use cache";
  cacheLife("hours");
  return gql(SalonQuery, { mood: mood ?? null, length: length ?? null });
}
