/* eslint-disable */
import type { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** File format of a book, detected from its bytes */
export type DocumentFormat =
  | 'EPUB'
  | 'PDF';

/** Processing state of an imported book file */
export type DocumentStatus =
  | 'FAILED'
  | 'PENDING'
  | 'PROCESSING'
  | 'READY';

export type SalonPaintingFragment = { slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null };

export type SalonTrackFragment = { slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null };

export type SalonPoemFragment = { slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, texts: Array<{ text: string, language: { code: string } }> };

export type SalonQueryVariables = Exact<{
  mood?: string | null | undefined;
}>;


export type SalonQuery = { salon: { date: string, mood: { slug: string, name: string } | null, painting: { slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null } | null, track: { slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null } | null, poem: { slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, texts: Array<{ text: string, language: { code: string } }> } | null, novel: { slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> } | null, dialogue: Array<{ slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }>, set: { painting: { slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null } | null, track: { slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null } | null, poem: { slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, texts: Array<{ text: string, language: { code: string } }> } | null } }, moods: Array<{ slug: string, name: string }> };

export type PairingQueryVariables = Exact<{
  painting: string;
}>;


export type PairingQuery = { pairsWith: { track: { slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null } | null } | null };

export class TypedDocumentString<TResult, TVariables>
  extends String
  implements DocumentTypeDecoration<TResult, TVariables>
{
  __apiType?: NonNullable<DocumentTypeDecoration<TResult, TVariables>['__apiType']>;
  private value: string;
  public __meta__?: Record<string, any> | undefined;

  constructor(value: string, __meta__?: Record<string, any> | undefined) {
    super(value);
    this.value = value;
    this.__meta__ = __meta__;
  }

  override toString(): string & DocumentTypeDecoration<TResult, TVariables> {
    return this.value;
  }
}
export const SalonPaintingFragmentDoc = new TypedDocumentString(`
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
    `, {"fragmentName":"SalonPainting"}) as unknown as TypedDocumentString<SalonPaintingFragment, unknown>;
export const SalonTrackFragmentDoc = new TypedDocumentString(`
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
    `, {"fragmentName":"SalonTrack"}) as unknown as TypedDocumentString<SalonTrackFragment, unknown>;
export const SalonPoemFragmentDoc = new TypedDocumentString(`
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
    `, {"fragmentName":"SalonPoem"}) as unknown as TypedDocumentString<SalonPoemFragment, unknown>;
export const SalonDocument = new TypedDocumentString(`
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
}`) as unknown as TypedDocumentString<SalonQuery, SalonQueryVariables>;
export const PairingDocument = new TypedDocumentString(`
    query Pairing($painting: String!) {
  pairsWith(painting: $painting) {
    track {
      ...SalonTrack
    }
  }
}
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
}`) as unknown as TypedDocumentString<PairingQuery, PairingQueryVariables>;