import { cacheLife } from "next/cache";
import { graphql } from "@/gql";
import type { WorkKind } from "@/gql/graphql";
import { gql } from "@/lib/api";

const SuggestQuery = graphql(`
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
`);

/** What a search box offers for `q`: artists first, then works, 10 at most. */
export async function getSuggestions(kind: WorkKind, q: string) {
  "use cache";
  cacheLife("hours");
  return (await gql(SuggestQuery, { kind, q })).suggest;
}

export type Suggestion = Awaited<ReturnType<typeof getSuggestions>>[number];
