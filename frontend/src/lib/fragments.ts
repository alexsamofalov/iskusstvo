import { graphql } from "@/gql";

/** The fields every card shows of a painting, a track and a poem. */
export const SalonPaintingFragment = graphql(`
  fragment SalonPainting on Painting {
    id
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
      slug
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
    id
    slug
    title
    year {
      from
      to
      circa
    }
    artists {
      slug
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
