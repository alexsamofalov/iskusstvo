"use server";

import { graphql } from "@/gql";
import type { WorkKind } from "@/gql/graphql";
import { gqlWith } from "@/lib/api";
import { visitorHeaders } from "@/lib/session";

export interface WorkRef {
  kind: WorkKind;
  id: string;
}

export interface WorkState {
  likes: number;
  liked: boolean;
  favorited: boolean;
}

const WorkStatesQuery = graphql(`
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
`);

const LikeMutation = graphql(`
  mutation Like($item: WorkRefInput!) {
    like(item: $item) {
      likes
      liked
      favorited
    }
  }
`);
const UnlikeMutation = graphql(`
  mutation Unlike($item: WorkRefInput!) {
    unlike(item: $item) {
      likes
      liked
      favorited
    }
  }
`);
const FavoriteMutation = graphql(`
  mutation Favorite($item: WorkRefInput!) {
    favorite(item: $item) {
      likes
      liked
      favorited
    }
  }
`);
const UnfavoriteMutation = graphql(`
  mutation Unfavorite($item: WorkRefInput!) {
    unfavorite(item: $item) {
      likes
      liked
      favorited
    }
  }
`);

const KINDS = new Set<string>([
  "PAINTING",
  "TRACK",
  "POEM",
  "NOVEL",
  "ARTIST",
] satisfies WorkKind[]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only well-formed refs reach the API: these arrive from the browser. */
function clean(refs: unknown): WorkRef[] {
  if (!Array.isArray(refs)) return [];
  return refs
    .filter(
      (r): r is WorkRef =>
        typeof r === "object" &&
        r !== null &&
        KINDS.has((r as WorkRef).kind) &&
        typeof (r as WorkRef).id === "string" &&
        UUID.test((r as WorkRef).id),
    )
    .slice(0, 200)
    .map(({ kind, id }) => ({ kind, id }));
}

/**
 * Like counts of the items, and the visitor's likes and saves; `viewer` is who asked (null for a
 * guest), so the page can tell when someone signed in or out.
 */
export async function loadWorkStates(
  refs: WorkRef[],
): Promise<{ viewer: string | null; states: (WorkRef & WorkState)[] }> {
  const items = clean(refs);
  if (!items.length) return { viewer: null, states: [] };
  const data = await gqlWith(await visitorHeaders())(WorkStatesQuery, {
    items,
  });
  return { viewer: data.me?.id ?? null, states: data.workStates };
}

/** Likes or saves an item, or takes it back. `signed-out` when the session has ended. */
export async function setWorkMark(
  ref: WorkRef,
  mark: "like" | "favorite",
  on: boolean,
): Promise<WorkState | "signed-out" | "failed"> {
  const [item] = clean([ref]);
  if (!item || (mark !== "like" && mark !== "favorite")) return "failed";
  const run = gqlWith(await visitorHeaders());
  try {
    if (mark === "like")
      return on
        ? (await run(LikeMutation, { item })).like
        : (await run(UnlikeMutation, { item })).unlike;
    return on
      ? (await run(FavoriteMutation, { item })).favorite
      : (await run(UnfavoriteMutation, { item })).unfavorite;
  } catch (error) {
    return /Unauthorized|UNAUTHENTICATED|signed in/i.test(String(error)) ? "signed-out" : "failed";
  }
}
