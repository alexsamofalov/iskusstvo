import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import { gql } from "@/lib/api";

export const SalonPaintingFragment = graphql(`
  fragment SalonPainting on Painting {
    slug
    name
    medium
    description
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
        image
      }
    }
  }
`);

export const SalonTrackFragment = graphql(`
  fragment SalonTrack on MusicTrack {
    slug
    title
    description
    year {
      from
      to
      circa
    }
    artists {
      name
    }
    genres {
      name
    }
    styles {
      name
    }
    audio {
      url
      durationMs
    }
  }
`);

export const SalonPoemFragment = graphql(`
  fragment SalonPoem on Poem {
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
    texts {
      text
      language {
        code
      }
    }
  }
`);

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
        slug
        title
        description
        year {
          from
          to
          circa
        }
        artists {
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

const PairingQuery = graphql(`
  query Pairing($painting: String!) {
    pairsWith(painting: $painting) {
      track {
        ...SalonTrack
      }
    }
  }
`);

/** Today's salon: the same all day, so it's cached for an hour at a time. */
export async function getSalon(mood: string | undefined) {
  "use cache";
  cacheLife("hours");
  return gql(SalonQuery, { mood: mood ?? null });
}

/** Music that goes with a painting. */
export async function getPairing(painting: string) {
  "use cache";
  cacheLife("hours");
  return (await gql(PairingQuery, { painting })).pairsWith;
}
