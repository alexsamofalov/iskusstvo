"use server";

import type { WorkKind } from "@/gql/graphql";
import { parseQuery } from "@/lib/search";
import { getSuggestions, type Suggestion } from "./search.data";

const KINDS: readonly WorkKind[] = ["PAINTING", "TRACK", "POEM", "NOVEL"];

/** Suggestions for the browser as one types; none for a malformed ask or when the API fails. */
export async function suggestions(kind: WorkKind, q: string): Promise<Suggestion[]> {
  const text = parseQuery(q);
  if (!KINDS.includes(kind) || !text) return [];
  return getSuggestions(kind, text).catch(() => []);
}
