import { graphql } from "@/gql";

/** The fields every card shows of a painting, a track, a poem and a novel. */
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

export const SalonNovelFragment = graphql(`
  fragment SalonNovel on Novel {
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
`);

/** Any work in a grid: something a member saved, liked or put in a gallery. */
export const WorkTileFragment = graphql(`
  fragment WorkTile on WorkItem {
    __typename
    ... on Painting {
      ...SalonPainting
    }
    ... on MusicTrack {
      ...SalonTrack
    }
    ... on Poem {
      ...SalonPoem
    }
    ... on Novel {
      ...SalonNovel
      image {
        dominantColor
        ratio
        urls {
          desktopThumb
          image
        }
      }
    }
    ... on Artist {
      id
      slug
      name
      birthYear
      deathYear
      images {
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
