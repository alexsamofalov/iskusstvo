import { cache } from "react";
import { graphql } from "@/gql";
import type { CollectionType } from "@/gql/graphql";
import { gqlWith } from "@/lib/api";
import { visitorHeaders } from "@/lib/session";

const CollectionQuery = graphql(`
  query CollectionPage($id: ID!) {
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
      items(first: 500) {
        kind
        id
        position
        item {
          ...WorkTile
        }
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
 * A gallery or playlist as the visitor sees it: public, or their own. Null when there is none to
 * see (a private one of someone else's looks the same as one that doesn't exist). Reads the
 * visitor: behind `<Suspense>`, never in `'use cache'`.
 */
export const getCollection = cache(async (id: string) => {
  if (!UUID.test(id)) return null;
  try {
    return (await gqlWith(await visitorHeaders())(CollectionQuery, { id })).collection;
  } catch (error) {
    if (/No such collection/.test(String(error))) return null;
    throw error;
  }
});

export type CollectionView = NonNullable<Awaited<ReturnType<typeof getCollection>>>;

/** The visitor's galleries or playlists, last changed first; null for a guest. */
export async function getMyCollections(type: CollectionType) {
  const { me } = await gqlWith(await visitorHeaders())(MyCollectionsQuery, { type });
  return me ? me.collections : null;
}
