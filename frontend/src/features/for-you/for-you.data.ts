import { graphql } from "@/gql";
import { gqlWith } from "@/lib/api";
import { visitorHeaders } from "@/lib/session";

const ForYouQuery = graphql(`
  query ForYou($after: String) {
    forYou(after: $after) {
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
`);

export type ForYouPage = Awaited<ReturnType<typeof getForYou>>;
export type FeedWork = ForYouPage["items"][number];

/**
 * A page of the endless feed: picked from what the visitor liked, or (a guest, no likes yet) the
 * most liked works and then the rest. Reads the visitor: never in `'use cache'`.
 */
export async function getForYou(after?: string) {
  return (await gqlWith(await visitorHeaders())(ForYouQuery, { after })).forYou;
}
