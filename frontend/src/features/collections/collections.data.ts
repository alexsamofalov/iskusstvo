import { cache } from "react";
import { graphql } from "@/gql";
import type { CollectionType, WorkKind } from "@/gql/graphql";
import { gqlWith } from "@/lib/api";
import { visitorHeaders } from "@/lib/session";
import { ALL_ITEMS } from "./limits";

const CollectionQuery = graphql(`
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
`);

const CollectionItemsQuery = graphql(`
  query CollectionItems($id: ID!, $kinds: [WorkKind!], $first: Int!, $offset: Int!) {
    collection(id: $id) {
      items(kinds: $kinds, first: $first, offset: $offset) {
        ...CollectionEntry
      }
    }
  }
`);


const MyCollectionsQuery = graphql(`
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
  }
`);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A gallery or playlist as the visitor sees it: public, or their own, with its first `first`
 * works (of the kinds given, a comma-separated list; all when empty). Null when there is none to
 * see (a private one of someone else's looks the same as one that doesn't exist). Reads the
 * visitor: behind `<Suspense>`, never in `'use cache'`.
 */
export const getCollection = cache(async (id: string, first = ALL_ITEMS, kinds = "") => {
  if (!UUID.test(id)) return null;
  try {
    return (
      await gqlWith(await visitorHeaders())(CollectionQuery, {
        id,
        first,
        kinds: kinds ? (kinds.split(",") as WorkKind[]) : null,
      })
    ).collection;
  } catch (error) {
    if (/No such collection/.test(String(error))) return null;
    throw error;
  }
});

export type CollectionView = NonNullable<Awaited<ReturnType<typeof getCollection>>>;

/** Some of a collection's works, in order: `first` after skipping `offset`, of the kinds given. */
export async function getCollectionItems(
  id: string,
  kinds: WorkKind[] | null,
  first: number,
  offset: number,
) {
  const { collection } = await gqlWith(await visitorHeaders())(CollectionItemsQuery, {
    id,
    kinds,
    first,
    offset,
  });
  return collection.items;
}

/** The visitor's galleries or playlists, last changed first; null for a guest. */
export async function getMyCollections(type: CollectionType) {
  const { me } = await gqlWith(await visitorHeaders())(MyCollectionsQuery, { type });
  return me ? me.collections : null;
}
