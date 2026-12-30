/* eslint-disable */
import type { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** A gallery holds paintings, music, poems and novels; a playlist, tracks */
export type CollectionType =
  | 'GALLERY'
  | 'PLAYLIST';

export type CreateCollectionInput = {
  /** Up to 1000 characters */
  description?: string | null | undefined;
  /** Works to start with, in order */
  items?: Array<WorkRefInput> | null | undefined;
  /** 1 to 80 characters */
  name: string;
  type: CollectionType;
  visibility?: Visibility;
};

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

/** How long a novel takes to read, by its words: up to 10 minutes, 30, an hour, three hours, or longer */
export type ReadingLength =
  | 'AN_HOUR'
  | 'HALF_AN_HOUR'
  | 'LONGER'
  | 'TEN_MINUTES'
  | 'THREE_HOURS';

export type ReadingPlaceInput = {
  at: number;
  bookId: string | number;
  chapter: number;
  progress: number;
  /** When it was read (default now); a later place wins */
  readAt?: unknown;
};

/** Books being read, or books read */
export type ReadingStatus =
  | 'FINISHED'
  | 'READING';

/** What a search suggests: an artist, or a work */
export type SuggestionType =
  | 'ARTIST'
  | 'WORK';

export type UpdateCollectionInput = {
  /** An empty one takes the description away */
  description?: string | null | undefined;
  name?: string | null | undefined;
  visibility?: Visibility | null | undefined;
};

/** Public: anyone can open it. Private: only its owner */
export type Visibility =
  | 'PRIVATE'
  | 'PUBLIC';

/** A kind of catalog item: a painting, a track, a poem, a novel or an artist */
export type WorkKind =
  | 'ARTIST'
  | 'NOVEL'
  | 'PAINTING'
  | 'POEM'
  | 'TRACK';

export type WorkRefInput = {
  id: string | number;
  kind: WorkKind;
};

export type MeQueryVariables = Exact<{ [key: string]: never; }>;


export type MeQuery = { me: { id: string, name: string, email: string, emailVerified: boolean, country: string | null, avatar: string | null, hasPassword: boolean, providers: Array<string> } | null };

export type ArtistPageQueryVariables = Exact<{
  slug: string;
}>;


export type ArtistPageQuery = { artist: { id: string, slug: string, name: string, birthYear: number | null, deathYear: number | null, biography: string | null, professions: Array<{ slug: string, name: string }>, images: Array<{ dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } }>, paintings: Array<{ slug: string, name: string, medium: string | null, year: { from: number, to: number, circa: boolean } | null, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }>, musicTracks: Array<{ id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null }>, poems: Array<{ id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> }>, novels: Array<{ slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> }> } | null };

export type PaintingQueryVariables = Exact<{
  slug: string;
}>;


export type PaintingQuery = { painting: { inventoryNumber: string | null, id: string, slug: string, name: string, medium: string | null, description: string | null, dimensions: { heightCm: number | null, widthCm: number | null } | null, museum: { name: string } | null, moods: Array<{ slug: string, name: string }>, styles: Array<{ slug: string, name: string }>, artists: Array<{ slug: string, birthYear: number | null, deathYear: number | null, name: string }>, year: { from: number, to: number, circa: boolean } | null, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null } | null };

export type PairingQueryVariables = Exact<{
  painting: string;
}>;


export type PairingQuery = { pairsWith: { mood: { slug: string, name: string } | null, track: { id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null } | null, poem: { slug: string, title: string, artists: Array<{ name: string }> } | null } | null };

export type RelatedPaintingsQueryVariables = Exact<{
  id: string | number;
  first: number;
  offset: number;
}>;


export type RelatedPaintingsQuery = { related: Array<{ item:
      | { id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }
      | Record<PropertyKey, never>
     }> };

export type CollectionPickerQueryVariables = Exact<{
  type: CollectionType;
  item: WorkRefInput;
}>;


export type CollectionPickerQuery = { me: { id: string, collections: Array<{ id: string, name: string, visibility: Visibility, itemCount: number, has: boolean }> } | null };

export type LikedToStartWithQueryVariables = Exact<{
  kind?: WorkKind | null | undefined;
}>;


export type LikedToStartWithQuery = { me: { likes: { edges: Array<{ node: { kind: WorkKind, id: string, item:
            | { __typename: 'Artist' }
            | { __typename: 'MusicTrack', title: string }
            | { __typename: 'Novel', title: string }
            | { __typename: 'Painting', name: string, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }
            | { __typename: 'Poem', title: string }
           } }> } } | null };

export type CreateCollectionMutationVariables = Exact<{
  input: CreateCollectionInput;
}>;


export type CreateCollectionMutation = { createCollection: { id: string, name: string } };

export type UpdateCollectionMutationVariables = Exact<{
  id: string | number;
  input: UpdateCollectionInput;
}>;


export type UpdateCollectionMutation = { updateCollection: { id: string } };

export type DeleteCollectionMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteCollectionMutation = { deleteCollection: boolean };

export type AddToCollectionMutationVariables = Exact<{
  id: string | number;
  item: WorkRefInput;
}>;


export type AddToCollectionMutation = { addToCollection: { id: string } };

export type RemoveFromCollectionMutationVariables = Exact<{
  id: string | number;
  item: WorkRefInput;
}>;


export type RemoveFromCollectionMutation = { removeFromCollection: { id: string } };

export type CollectionHasQueryVariables = Exact<{
  id: string | number;
  item: WorkRefInput;
}>;


export type CollectionHasQuery = { collection: { has: boolean } };

export type MoveInCollectionMutationVariables = Exact<{
  id: string | number;
  item: WorkRefInput;
  position: number;
}>;


export type MoveInCollectionMutation = { moveInCollection: { id: string } };

export type LikeCollectionMutationVariables = Exact<{
  id: string | number;
}>;


export type LikeCollectionMutation = { likeCollection: { likes: number, liked: boolean } };

export type UnlikeCollectionMutationVariables = Exact<{
  id: string | number;
}>;


export type UnlikeCollectionMutation = { unlikeCollection: { likes: number, liked: boolean } };

export type CollectionPageQueryVariables = Exact<{
  id: string | number;
  first: number;
  kinds?: Array<WorkKind> | WorkKind | null | undefined;
}>;


export type CollectionPageQuery = { collection: { id: string, type: CollectionType, name: string, description: string | null, visibility: Visibility, mine: boolean, likes: number, liked: boolean, itemCount: number, updatedAt: unknown, owner: { name: string, avatar: string | null }, kindCounts: Array<{ kind: WorkKind, count: number }>, cover: Array<{ kind: WorkKind, id: string, position: number, item:
        | { __typename: 'Artist', id: string, slug: string, name: string, birthYear: number | null, deathYear: number | null, images: Array<{ dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } }> }
        | { __typename: 'MusicTrack', id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null }
        | { __typename: 'Novel', id: string, slug: string, title: string, description: string | null, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> }
        | { __typename: 'Painting', id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }
        | { __typename: 'Poem', id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> }
       }>, items: Array<{ kind: WorkKind, id: string, position: number, item:
        | { __typename: 'Artist', id: string, slug: string, name: string, birthYear: number | null, deathYear: number | null, images: Array<{ dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } }> }
        | { __typename: 'MusicTrack', id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null }
        | { __typename: 'Novel', id: string, slug: string, title: string, description: string | null, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> }
        | { __typename: 'Painting', id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }
        | { __typename: 'Poem', id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> }
       }> } };

export type CollectionEntryFragment = { kind: WorkKind, id: string, position: number, item:
    | { __typename: 'Artist', id: string, slug: string, name: string, birthYear: number | null, deathYear: number | null, images: Array<{ dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } }> }
    | { __typename: 'MusicTrack', id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null }
    | { __typename: 'Novel', id: string, slug: string, title: string, description: string | null, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> }
    | { __typename: 'Painting', id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }
    | { __typename: 'Poem', id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> }
   };

export type CollectionItemsQueryVariables = Exact<{
  id: string | number;
  kinds?: Array<WorkKind> | WorkKind | null | undefined;
  first: number;
  offset: number;
}>;


export type CollectionItemsQuery = { collection: { items: Array<{ kind: WorkKind, id: string, position: number, item:
        | { __typename: 'Artist', id: string, slug: string, name: string, birthYear: number | null, deathYear: number | null, images: Array<{ dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } }> }
        | { __typename: 'MusicTrack', id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null }
        | { __typename: 'Novel', id: string, slug: string, title: string, description: string | null, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> }
        | { __typename: 'Painting', id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }
        | { __typename: 'Poem', id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> }
       }> } };

export type MyCollectionsQueryVariables = Exact<{
  type: CollectionType;
}>;


export type MyCollectionsQuery = { me: { id: string, collections: Array<{ id: string, type: CollectionType, name: string, visibility: Visibility, itemCount: number, likes: number, updatedAt: unknown, items: Array<{ kind: WorkKind, id: string, item:
          | { name: string, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }
          | Record<PropertyKey, never>
         }> }> } | null };

export type CollectionCardFragment = { id: string, type: CollectionType, name: string, visibility: Visibility, itemCount: number, likes: number, updatedAt: unknown, items: Array<{ kind: WorkKind, id: string, item:
      | { name: string, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }
      | Record<PropertyKey, never>
     }> };

export type ForYouQueryVariables = Exact<{
  after?: string | null | undefined;
  length?: ReadingLength | null | undefined;
}>;


export type ForYouQuery = { forYou: { personal: boolean, next: string | null, items: Array<{ kind: WorkKind, id: string, related: boolean, item:
        | { __typename: 'Artist', id: string, slug: string, name: string, birthYear: number | null, deathYear: number | null, images: Array<{ dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } }> }
        | { __typename: 'MusicTrack', id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null }
        | { __typename: 'Novel', id: string, slug: string, title: string, description: string | null, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> }
        | { __typename: 'Painting', id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }
        | { __typename: 'Poem', id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> }
       }> } };

export type GalleryQueryVariables = Exact<{
  mood?: string | null | undefined;
  style?: string | null | undefined;
  country?: string | null | undefined;
  century?: number | null | undefined;
  artist?: string | null | undefined;
  q?: string | null | undefined;
  first: number;
  offset: number;
}>;


export type GalleryQuery = { gallery: { total: number, artist: { slug: string, name: string } | null, countries: Array<{ works: number, term: { slug: string, name: string } }>, centuries: Array<{ century: number, works: number }>, featured: Array<{ id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }>, paintings: Array<{ id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }>, moods: Array<{ works: number, term: { slug: string, name: string } }>, styles: Array<{ works: number, term: { slug: string, name: string } }> } };

export type ShelfQueryVariables = Exact<{
  kind: WorkKind;
  mood?: string | null | undefined;
  country?: string | null | undefined;
  century?: number | null | undefined;
  length?: ReadingLength | null | undefined;
  artist?: string | null | undefined;
  q?: string | null | undefined;
  first: number;
  offset: number;
}>;


export type ShelfQuery = { shelf: { total: number, artist: { slug: string, name: string } | null, moods: Array<{ works: number, term: { slug: string, name: string } }>, countries: Array<{ works: number, term: { slug: string, name: string } }>, centuries: Array<{ century: number, works: number }>, lengths: Array<{ length: ReadingLength, works: number }>, novels: Array<{ slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null } } | null, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> }>, poems: Array<{ id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> }> } };

export type ShelfNovelFragment = { slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null } } | null, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> };

export type ListeningQueryVariables = Exact<{
  mood?: string | null | undefined;
  composer?: string | null | undefined;
  country?: string | null | undefined;
  century?: number | null | undefined;
  q?: string | null | undefined;
}>;


export type ListeningQuery = { listening: { total: number, artist: { slug: string, name: string } | null, countries: Array<{ works: number, term: { slug: string, name: string } }>, centuries: Array<{ century: number, works: number }>, composers: Array<{ tracks: number, artist: { slug: string, name: string, images: Array<{ dominantColor: string | null, urls: { desktopThumb: string | null } }> } }>, moods: Array<{ tracks: number, mood: { slug: string, name: string } }>, tracks: Array<{ id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null }> } };

export type PaintingForQueryVariables = Exact<{
  track: string;
}>;


export type PaintingForQuery = { paintingFor: { slug: string, name: string, artists: Array<{ name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null } | null };

export type PoemPageQueryVariables = Exact<{
  slug: string;
}>;


export type PoemPageQuery = { poem: { description: string | null, id: string, slug: string, title: string, moods: Array<{ slug: string, name: string }>, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> } | null };

export type ReaderBookQueryVariables = Exact<{
  slug: string;
}>;


export type ReaderBookQuery = { book: { id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, cover: { dominantColor: string | null, urls: { desktopThumb: string | null } } | null, file: { url: string | null, format: DocumentFormat | null, status: DocumentStatus } | null, contents: Array<{ novel: { title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ name: string }> } | null }> } | null };

export type SaveReadingPlaceMutationVariables = Exact<{
  input: ReadingPlaceInput;
}>;


export type SaveReadingPlaceMutation = { saveReadingPlace: { finishedAt: unknown } };

export type MarkBookReadMutationVariables = Exact<{
  bookId: string | number;
}>;


export type MarkBookReadMutation = { markBookRead: { finishedAt: unknown } };

export type MarkBookUnreadMutationVariables = Exact<{
  bookId: string | number;
}>;


export type MarkBookUnreadMutation = { markBookUnread: { finishedAt: unknown } | null };

export type ReadingPlaceQueryVariables = Exact<{
  bookId: string | number;
}>;


export type ReadingPlaceQuery = { me: { id: string } | null, readingProgress: { chapter: number, at: number, updatedAt: unknown, finishedAt: unknown } | null };

export type YourReadingQueryVariables = Exact<{
  status: ReadingStatus;
  first: number;
}>;


export type YourReadingQuery = { me: { reading: Array<{ bookId: string, progress: number, minutesLeft: number | null, updatedAt: unknown, finishedAt: unknown, book: { slug: string, title: string, cover: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null, contents: Array<{ novel: { title: string, artists: Array<{ name: string }> } | null }> } }> } | null };

export type SalonQueryVariables = Exact<{
  mood?: string | null | undefined;
  length?: ReadingLength | null | undefined;
}>;


export type SalonQuery = { salon: { date: string, mood: { slug: string, name: string } | null, painting: { id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null } | null, track: { id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null } | null, poem: { id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> } | null, novel: { id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> } | null, dialogue: Array<{ id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }>, set: { painting: { id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null } | null, track: { id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null } | null, poem: { id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> } | null } }, moods: Array<{ slug: string, name: string }> };

export type SuggestQueryVariables = Exact<{
  kind: WorkKind;
  q: string;
}>;


export type SuggestQuery = { suggest: Array<{ type: SuggestionType, slug: string, name: string, birthYear: number | null, deathYear: number | null, works: number | null, artistName: string | null, year: number | null }> };

export type YourSavedQueryVariables = Exact<{
  kind?: WorkKind | null | undefined;
  first: number;
  favorites: boolean;
}>;


export type YourSavedQuery = { me: { favorites?: { edges: Array<{ node: { kind: WorkKind, id: string, item:
            | { __typename: 'Artist', id: string, slug: string, name: string, birthYear: number | null, deathYear: number | null, images: Array<{ dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } }> }
            | { __typename: 'MusicTrack', id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null }
            | { __typename: 'Novel', id: string, slug: string, title: string, description: string | null, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> }
            | { __typename: 'Painting', id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }
            | { __typename: 'Poem', id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> }
           } }>, pageInfo: { hasNextPage: boolean } }, likes?: { edges: Array<{ node: { kind: WorkKind, id: string, item:
            | { __typename: 'Artist', id: string, slug: string, name: string, birthYear: number | null, deathYear: number | null, images: Array<{ dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } }> }
            | { __typename: 'MusicTrack', id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null }
            | { __typename: 'Novel', id: string, slug: string, title: string, description: string | null, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> }
            | { __typename: 'Painting', id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }
            | { __typename: 'Poem', id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> }
           } }>, pageInfo: { hasNextPage: boolean } } } | null };

export type SavedWorksFragment = { edges: Array<{ node: { kind: WorkKind, id: string, item:
        | { __typename: 'Artist', id: string, slug: string, name: string, birthYear: number | null, deathYear: number | null, images: Array<{ dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } }> }
        | { __typename: 'MusicTrack', id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null }
        | { __typename: 'Novel', id: string, slug: string, title: string, description: string | null, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> }
        | { __typename: 'Painting', id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null }
        | { __typename: 'Poem', id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> }
       } }>, pageInfo: { hasNextPage: boolean } };

export type SalonPaintingFragment = { id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null };

export type SalonTrackFragment = { id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null };

export type SalonPoemFragment = { id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> };

export type SalonNovelFragment = { id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> };

type WorkTile_Artist_Fragment = { __typename: 'Artist', id: string, slug: string, name: string, birthYear: number | null, deathYear: number | null, images: Array<{ dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } }> };

type WorkTile_MusicTrack_Fragment = { __typename: 'MusicTrack', id: string, slug: string, title: string, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, genres: Array<{ name: string }>, styles: Array<{ name: string }>, audio: { url: string | null, durationMs: number | null } | null };

type WorkTile_Novel_Fragment = { __typename: 'Novel', id: string, slug: string, title: string, description: string | null, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, books: Array<{ book: { slug: string, file: { format: DocumentFormat | null, status: DocumentStatus } | null } }> };

type WorkTile_Painting_Fragment = { __typename: 'Painting', id: string, slug: string, name: string, medium: string | null, description: string | null, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, image: { dominantColor: string | null, ratio: number | null, urls: { desktopThumb: string | null, image: string | null } } | null };

type WorkTile_Poem_Fragment = { __typename: 'Poem', id: string, slug: string, title: string, year: { from: number, to: number, circa: boolean } | null, artists: Array<{ slug: string, name: string }>, texts: Array<{ text: string, language: { code: string } }> };

export type WorkTileFragment =
  | WorkTile_Artist_Fragment
  | WorkTile_MusicTrack_Fragment
  | WorkTile_Novel_Fragment
  | WorkTile_Painting_Fragment
  | WorkTile_Poem_Fragment
;

export type WorkStatesQueryVariables = Exact<{
  items: Array<WorkRefInput> | WorkRefInput;
}>;


export type WorkStatesQuery = { me: { id: string } | null, workStates: Array<{ kind: WorkKind, id: string, likes: number, liked: boolean, favorited: boolean }> };

export type LikeMutationVariables = Exact<{
  item: WorkRefInput;
}>;


export type LikeMutation = { like: { likes: number, liked: boolean, favorited: boolean } };

export type UnlikeMutationVariables = Exact<{
  item: WorkRefInput;
}>;


export type UnlikeMutation = { unlike: { likes: number, liked: boolean, favorited: boolean } };

export type FavoriteMutationVariables = Exact<{
  item: WorkRefInput;
}>;


export type FavoriteMutation = { favorite: { likes: number, liked: boolean, favorited: boolean } };

export type UnfavoriteMutationVariables = Exact<{
  item: WorkRefInput;
}>;


export type UnfavoriteMutation = { unfavorite: { likes: number, liked: boolean, favorited: boolean } };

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
    `, {"fragmentName":"SalonPainting"}) as unknown as TypedDocumentString<SalonPaintingFragment, unknown>;
export const SalonTrackFragmentDoc = new TypedDocumentString(`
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
    `, {"fragmentName":"SalonTrack"}) as unknown as TypedDocumentString<SalonTrackFragment, unknown>;
export const SalonPoemFragmentDoc = new TypedDocumentString(`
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
    `, {"fragmentName":"SalonPoem"}) as unknown as TypedDocumentString<SalonPoemFragment, unknown>;
export const SalonNovelFragmentDoc = new TypedDocumentString(`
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
    `, {"fragmentName":"SalonNovel"}) as unknown as TypedDocumentString<SalonNovelFragment, unknown>;
export const WorkTileFragmentDoc = new TypedDocumentString(`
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
}`, {"fragmentName":"WorkTile"}) as unknown as TypedDocumentString<WorkTileFragment, unknown>;
export const CollectionEntryFragmentDoc = new TypedDocumentString(`
    fragment CollectionEntry on CollectionItem {
  kind
  id
  position
  item {
    ...WorkTile
  }
}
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
}`, {"fragmentName":"CollectionEntry"}) as unknown as TypedDocumentString<CollectionEntryFragment, unknown>;
export const CollectionCardFragmentDoc = new TypedDocumentString(`
    fragment CollectionCard on Collection {
  id
  type
  name
  visibility
  itemCount
  likes
  updatedAt
  items(first: 4, kind: PAINTING) {
    kind
    id
    item {
      ... on Painting {
        name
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
  }
}
    `, {"fragmentName":"CollectionCard"}) as unknown as TypedDocumentString<CollectionCardFragment, unknown>;
export const ShelfNovelFragmentDoc = new TypedDocumentString(`
    fragment ShelfNovel on Novel {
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
    `, {"fragmentName":"ShelfNovel"}) as unknown as TypedDocumentString<ShelfNovelFragment, unknown>;
export const SavedWorksFragmentDoc = new TypedDocumentString(`
    fragment SavedWorks on SavedWorkConnection {
  edges {
    node {
      kind
      id
      item {
        ...WorkTile
      }
    }
  }
  pageInfo {
    hasNextPage
  }
}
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
}`, {"fragmentName":"SavedWorks"}) as unknown as TypedDocumentString<SavedWorksFragment, unknown>;
export const MeDocument = new TypedDocumentString(`
    query Me {
  me {
    id
    name
    email
    emailVerified
    country
    avatar
    hasPassword
    providers
  }
}
    `) as unknown as TypedDocumentString<MeQuery, MeQueryVariables>;
export const ArtistPageDocument = new TypedDocumentString(`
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
}`) as unknown as TypedDocumentString<ArtistPageQuery, ArtistPageQueryVariables>;
export const PaintingDocument = new TypedDocumentString(`
    query Painting($slug: String!) {
  painting(slug: $slug) {
    ...SalonPainting
    inventoryNumber
    dimensions {
      heightCm
      widthCm
    }
    museum {
      name
    }
    moods {
      slug
      name
    }
    styles {
      slug
      name
    }
    artists {
      slug
      birthYear
      deathYear
    }
  }
}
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
}`) as unknown as TypedDocumentString<PaintingQuery, PaintingQueryVariables>;
export const PairingDocument = new TypedDocumentString(`
    query Pairing($painting: String!) {
  pairsWith(painting: $painting) {
    mood {
      slug
      name
    }
    track {
      ...SalonTrack
    }
    poem {
      slug
      title
      artists {
        name
      }
    }
  }
}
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
}`) as unknown as TypedDocumentString<PairingQuery, PairingQueryVariables>;
export const RelatedPaintingsDocument = new TypedDocumentString(`
    query RelatedPaintings($id: ID!, $first: Int!, $offset: Int!) {
  related(item: { kind: PAINTING, id: $id }, first: $first, offset: $offset) {
    item {
      ... on Painting {
        ...SalonPainting
      }
    }
  }
}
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
}`) as unknown as TypedDocumentString<RelatedPaintingsQuery, RelatedPaintingsQueryVariables>;
export const CollectionPickerDocument = new TypedDocumentString(`
    query CollectionPicker($type: CollectionType!, $item: WorkRefInput!) {
  me {
    id
    collections(type: $type) {
      id
      name
      visibility
      itemCount
      has(item: $item)
    }
  }
}
    `) as unknown as TypedDocumentString<CollectionPickerQuery, CollectionPickerQueryVariables>;
export const LikedToStartWithDocument = new TypedDocumentString(`
    query LikedToStartWith($kind: WorkKind) {
  me {
    likes(kind: $kind, first: 40) {
      edges {
        node {
          kind
          id
          item {
            __typename
            ... on Painting {
              name
              image {
                dominantColor
                ratio
                urls {
                  desktopThumb
                  image
                }
              }
            }
            ... on MusicTrack {
              title
            }
            ... on Poem {
              title
            }
            ... on Novel {
              title
            }
          }
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<LikedToStartWithQuery, LikedToStartWithQueryVariables>;
export const CreateCollectionDocument = new TypedDocumentString(`
    mutation CreateCollection($input: CreateCollectionInput!) {
  createCollection(input: $input) {
    id
    name
  }
}
    `) as unknown as TypedDocumentString<CreateCollectionMutation, CreateCollectionMutationVariables>;
export const UpdateCollectionDocument = new TypedDocumentString(`
    mutation UpdateCollection($id: ID!, $input: UpdateCollectionInput!) {
  updateCollection(id: $id, input: $input) {
    id
  }
}
    `) as unknown as TypedDocumentString<UpdateCollectionMutation, UpdateCollectionMutationVariables>;
export const DeleteCollectionDocument = new TypedDocumentString(`
    mutation DeleteCollection($id: ID!) {
  deleteCollection(id: $id)
}
    `) as unknown as TypedDocumentString<DeleteCollectionMutation, DeleteCollectionMutationVariables>;
export const AddToCollectionDocument = new TypedDocumentString(`
    mutation AddToCollection($id: ID!, $item: WorkRefInput!) {
  addToCollection(id: $id, item: $item) {
    id
  }
}
    `) as unknown as TypedDocumentString<AddToCollectionMutation, AddToCollectionMutationVariables>;
export const RemoveFromCollectionDocument = new TypedDocumentString(`
    mutation RemoveFromCollection($id: ID!, $item: WorkRefInput!) {
  removeFromCollection(id: $id, item: $item) {
    id
  }
}
    `) as unknown as TypedDocumentString<RemoveFromCollectionMutation, RemoveFromCollectionMutationVariables>;
export const CollectionHasDocument = new TypedDocumentString(`
    query CollectionHas($id: ID!, $item: WorkRefInput!) {
  collection(id: $id) {
    has(item: $item)
  }
}
    `) as unknown as TypedDocumentString<CollectionHasQuery, CollectionHasQueryVariables>;
export const MoveInCollectionDocument = new TypedDocumentString(`
    mutation MoveInCollection($id: ID!, $item: WorkRefInput!, $position: Int!) {
  moveInCollection(id: $id, item: $item, position: $position) {
    id
  }
}
    `) as unknown as TypedDocumentString<MoveInCollectionMutation, MoveInCollectionMutationVariables>;
export const LikeCollectionDocument = new TypedDocumentString(`
    mutation LikeCollection($id: ID!) {
  likeCollection(id: $id) {
    likes
    liked
  }
}
    `) as unknown as TypedDocumentString<LikeCollectionMutation, LikeCollectionMutationVariables>;
export const UnlikeCollectionDocument = new TypedDocumentString(`
    mutation UnlikeCollection($id: ID!) {
  unlikeCollection(id: $id) {
    likes
    liked
  }
}
    `) as unknown as TypedDocumentString<UnlikeCollectionMutation, UnlikeCollectionMutationVariables>;
export const CollectionPageDocument = new TypedDocumentString(`
    query CollectionPage($id: ID!, $first: Int!, $kinds: [WorkKind!]) {
  collection(id: $id) {
    id
    type
    name
    description
    visibility
    mine
    likes
    liked
    itemCount
    updatedAt
    owner {
      name
      avatar
    }
    kindCounts {
      kind
      count
    }
    cover: items(first: 5, kind: PAINTING) {
      kind
      id
      position
      item {
        ...WorkTile
      }
    }
    items(first: $first, kinds: $kinds) {
      ...CollectionEntry
    }
  }
}
    fragment CollectionEntry on CollectionItem {
  kind
  id
  position
  item {
    ...WorkTile
  }
}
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
}`) as unknown as TypedDocumentString<CollectionPageQuery, CollectionPageQueryVariables>;
export const CollectionItemsDocument = new TypedDocumentString(`
    query CollectionItems($id: ID!, $kinds: [WorkKind!], $first: Int!, $offset: Int!) {
  collection(id: $id) {
    items(kinds: $kinds, first: $first, offset: $offset) {
      ...CollectionEntry
    }
  }
}
    fragment CollectionEntry on CollectionItem {
  kind
  id
  position
  item {
    ...WorkTile
  }
}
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
}`) as unknown as TypedDocumentString<CollectionItemsQuery, CollectionItemsQueryVariables>;
export const MyCollectionsDocument = new TypedDocumentString(`
    query MyCollections($type: CollectionType!) {
  me {
    id
    collections(type: $type) {
      ...CollectionCard
    }
  }
}
    fragment CollectionCard on Collection {
  id
  type
  name
  visibility
  itemCount
  likes
  updatedAt
  items(first: 4, kind: PAINTING) {
    kind
    id
    item {
      ... on Painting {
        name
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
  }
}`) as unknown as TypedDocumentString<MyCollectionsQuery, MyCollectionsQueryVariables>;
export const ForYouDocument = new TypedDocumentString(`
    query ForYou($after: String, $length: ReadingLength) {
  forYou(after: $after, length: $length) {
    personal
    next
    items {
      kind
      id
      related
      item {
        ...WorkTile
      }
    }
  }
}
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
}`) as unknown as TypedDocumentString<ForYouQuery, ForYouQueryVariables>;
export const GalleryDocument = new TypedDocumentString(`
    query Gallery($mood: String, $style: String, $country: String, $century: Int, $artist: String, $q: String, $first: Int!, $offset: Int!) {
  gallery(
    mood: $mood
    style: $style
    country: $country
    century: $century
    artist: $artist
    q: $q
    first: $first
    offset: $offset
  ) {
    total
    artist {
      slug
      name
    }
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
    featured {
      ...SalonPainting
    }
    paintings {
      ...SalonPainting
    }
    moods {
      works
      term {
        slug
        name
      }
    }
    styles {
      works
      term {
        slug
        name
      }
    }
  }
}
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
}`) as unknown as TypedDocumentString<GalleryQuery, GalleryQueryVariables>;
export const ShelfDocument = new TypedDocumentString(`
    query Shelf($kind: WorkKind!, $mood: String, $country: String, $century: Int, $length: ReadingLength, $artist: String, $q: String, $first: Int!, $offset: Int!) {
  shelf(
    kind: $kind
    mood: $mood
    country: $country
    century: $century
    length: $length
    artist: $artist
    q: $q
    first: $first
    offset: $offset
  ) {
    total
    artist {
      slug
      name
    }
    moods {
      works
      term {
        slug
        name
      }
    }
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
    lengths {
      length
      works
    }
    novels {
      ...ShelfNovel
    }
    poems {
      ...SalonPoem
    }
  }
}
    fragment ShelfNovel on Novel {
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
}`) as unknown as TypedDocumentString<ShelfQuery, ShelfQueryVariables>;
export const ListeningDocument = new TypedDocumentString(`
    query Listening($mood: String, $composer: String, $country: String, $century: Int, $q: String) {
  listening(
    mood: $mood
    composer: $composer
    country: $country
    century: $century
    q: $q
    first: 40
  ) {
    artist {
      slug
      name
    }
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
}`) as unknown as TypedDocumentString<ListeningQuery, ListeningQueryVariables>;
export const PaintingForDocument = new TypedDocumentString(`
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
    `) as unknown as TypedDocumentString<PaintingForQuery, PaintingForQueryVariables>;
export const PoemPageDocument = new TypedDocumentString(`
    query PoemPage($slug: String!) {
  poem(slug: $slug) {
    ...SalonPoem
    description
    moods {
      slug
      name
    }
  }
}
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
}`) as unknown as TypedDocumentString<PoemPageQuery, PoemPageQueryVariables>;
export const ReaderBookDocument = new TypedDocumentString(`
    query ReaderBook($slug: String!) {
  book(slug: $slug) {
    id
    slug
    title
    year {
      from
      to
      circa
    }
    cover {
      dominantColor
      urls {
        desktopThumb
      }
    }
    file {
      url
      format
      status
    }
    contents {
      novel {
        title
        year {
          from
          to
          circa
        }
        artists {
          name
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<ReaderBookQuery, ReaderBookQueryVariables>;
export const SaveReadingPlaceDocument = new TypedDocumentString(`
    mutation SaveReadingPlace($input: ReadingPlaceInput!) {
  saveReadingPlace(input: $input) {
    finishedAt
  }
}
    `) as unknown as TypedDocumentString<SaveReadingPlaceMutation, SaveReadingPlaceMutationVariables>;
export const MarkBookReadDocument = new TypedDocumentString(`
    mutation MarkBookRead($bookId: ID!) {
  markBookRead(bookId: $bookId) {
    finishedAt
  }
}
    `) as unknown as TypedDocumentString<MarkBookReadMutation, MarkBookReadMutationVariables>;
export const MarkBookUnreadDocument = new TypedDocumentString(`
    mutation MarkBookUnread($bookId: ID!) {
  markBookUnread(bookId: $bookId) {
    finishedAt
  }
}
    `) as unknown as TypedDocumentString<MarkBookUnreadMutation, MarkBookUnreadMutationVariables>;
export const ReadingPlaceDocument = new TypedDocumentString(`
    query ReadingPlace($bookId: ID!) {
  me {
    id
  }
  readingProgress(bookId: $bookId) {
    chapter
    at
    updatedAt
    finishedAt
  }
}
    `) as unknown as TypedDocumentString<ReadingPlaceQuery, ReadingPlaceQueryVariables>;
export const YourReadingDocument = new TypedDocumentString(`
    query YourReading($status: ReadingStatus!, $first: Int!) {
  me {
    reading(status: $status, first: $first) {
      bookId
      progress
      minutesLeft
      updatedAt
      finishedAt
      book {
        slug
        title
        cover {
          dominantColor
          ratio
          urls {
            desktopThumb
            image
          }
        }
        contents {
          novel {
            title
            artists {
              name
            }
          }
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<YourReadingQuery, YourReadingQueryVariables>;
export const SalonDocument = new TypedDocumentString(`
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
}`) as unknown as TypedDocumentString<SalonQuery, SalonQueryVariables>;
export const SuggestDocument = new TypedDocumentString(`
    query Suggest($kind: WorkKind!, $q: String!) {
  suggest(kind: $kind, q: $q, first: 10) {
    type
    slug
    name
    birthYear
    deathYear
    works
    artistName
    year
  }
}
    `) as unknown as TypedDocumentString<SuggestQuery, SuggestQueryVariables>;
export const YourSavedDocument = new TypedDocumentString(`
    query YourSaved($kind: WorkKind, $first: Int!, $favorites: Boolean!) {
  me {
    favorites(kind: $kind, first: $first) @include(if: $favorites) {
      ...SavedWorks
    }
    likes(kind: $kind, first: $first) @skip(if: $favorites) {
      ...SavedWorks
    }
  }
}
    fragment SavedWorks on SavedWorkConnection {
  edges {
    node {
      kind
      id
      item {
        ...WorkTile
      }
    }
  }
  pageInfo {
    hasNextPage
  }
}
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
}`) as unknown as TypedDocumentString<YourSavedQuery, YourSavedQueryVariables>;
export const WorkStatesDocument = new TypedDocumentString(`
    query WorkStates($items: [WorkRefInput!]!) {
  me {
    id
  }
  workStates(items: $items) {
    kind
    id
    likes
    liked
    favorited
  }
}
    `) as unknown as TypedDocumentString<WorkStatesQuery, WorkStatesQueryVariables>;
export const LikeDocument = new TypedDocumentString(`
    mutation Like($item: WorkRefInput!) {
  like(item: $item) {
    likes
    liked
    favorited
  }
}
    `) as unknown as TypedDocumentString<LikeMutation, LikeMutationVariables>;
export const UnlikeDocument = new TypedDocumentString(`
    mutation Unlike($item: WorkRefInput!) {
  unlike(item: $item) {
    likes
    liked
    favorited
  }
}
    `) as unknown as TypedDocumentString<UnlikeMutation, UnlikeMutationVariables>;
export const FavoriteDocument = new TypedDocumentString(`
    mutation Favorite($item: WorkRefInput!) {
  favorite(item: $item) {
    likes
    liked
    favorited
  }
}
    `) as unknown as TypedDocumentString<FavoriteMutation, FavoriteMutationVariables>;
export const UnfavoriteDocument = new TypedDocumentString(`
    mutation Unfavorite($item: WorkRefInput!) {
  unfavorite(item: $item) {
    likes
    liked
    favorited
  }
}
    `) as unknown as TypedDocumentString<UnfavoriteMutation, UnfavoriteMutationVariables>;