import { graphql } from "@/gql";
import type { WorkKind } from "@/gql/graphql";
import { gqlWith } from "@/lib/api";
import { visitorHeaders } from "@/lib/session";

const SavedQuery = graphql(`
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
`);

/**
 * The visitor's favorites or likes, newest first. Reads the visitor: behind `<Suspense>`, never in
 * `'use cache'`. Null for a guest.
 */
export async function getSaved(list: "favorites" | "likes", kind: WorkKind | undefined, first: number) {
  const { me } = await gqlWith(await visitorHeaders())(SavedQuery, {
    kind,
    first,
    favorites: list === "favorites",
  });
  if (!me) return null;
  const page = list === "favorites" ? me.favorites : me.likes;
  return {
    items: page?.edges.map((e) => e.node) ?? [],
    more: page?.pageInfo.hasNextPage ?? false,
  };
}
