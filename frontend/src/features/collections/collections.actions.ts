"use server";

import { graphql } from "@/gql";
import type { CollectionEntryFragment, CollectionType, Visibility, WorkKind } from "@/gql/graphql";
import { gqlWith } from "@/lib/api";
import { visitorHeaders } from "@/lib/session";
import { getCollectionItems } from "./collections.data";
import { ALL_ITEMS } from "./limits";

export interface Ref {
  kind: WorkKind;
  id: string;
}

/** What a server function answers: its value, or why not. */
export type Outcome<T> = { ok: true; value: T } | { ok: false; error: string; signedOut?: boolean };

const KINDS = new Set<string>(["PAINTING", "TRACK", "POEM", "NOVEL", "ARTIST"] satisfies WorkKind[]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isRef = (r: unknown): r is Ref =>
  typeof r === "object" &&
  r !== null &&
  KINDS.has((r as Ref).kind) &&
  typeof (r as Ref).id === "string" &&
  UUID.test((r as Ref).id);
const refs = (list: unknown): Ref[] =>
  Array.isArray(list) ? list.filter(isRef).slice(0, 50).map(({ kind, id }) => ({ kind, id })) : [];
const id = (value: unknown): string => (typeof value === "string" && UUID.test(value) ? value : "");
const type = (value: unknown): CollectionType => (value === "PLAYLIST" ? "PLAYLIST" : "GALLERY");

/** Runs a call as the visitor; the API's message comes back as the error. */
async function run<T>(call: (api: ReturnType<typeof gqlWith>) => Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await call(gqlWith(await visitorHeaders())) };
  } catch (error) {
    const message = String(error instanceof Error ? error.message : error).replace(/^GraphQL: /, "");
    if (/Unauthorized|UNAUTHENTICATED|signed in/i.test(message))
      return { ok: false, error: "Your session has ended: sign in again.", signedOut: true };
    if (/Too Many Requests|ThrottlerException/i.test(message))
      return { ok: false, error: "That’s a lot at once: wait a minute and try again." };
    return { ok: false, error: message || "Something went wrong. Try again." };
  }
}

const PickerQuery = graphql(`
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
`);

export interface PickerCollection {
  id: string;
  name: string;
  visibility: Visibility;
  itemCount: number;
  /** Holds every one of the works. */
  has: boolean;
}

/** The visitor's galleries (or playlists), each with whether it holds all of `works` already. */
export async function pickerCollections(
  collectionType: CollectionType,
  works: Ref[],
): Promise<Outcome<PickerCollection[]>> {
  const items = refs(works).slice(0, 5);
  if (!items.length) return { ok: false, error: "Nothing to save." };
  return run(async (api) => {
    const answers = await Promise.all(
      items.map((item) => api(PickerQuery, { type: type(collectionType), item })),
    );
    if (!answers[0]!.me) throw new Error("UNAUTHENTICATED");
    return answers[0]!.me.collections.map((c, i) => ({
      id: c.id,
      name: c.name,
      visibility: c.visibility,
      itemCount: c.itemCount,
      has: answers.every((a) => a.me?.collections[i]?.has),
    }));
  });
}

const LikedQuery = graphql(`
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
`);

export interface StartWork extends Ref {
  title: string;
  image?: { dominantColor?: string | null; urls: { desktopThumb?: string | null } } | null;
}

/** The 8 works the visitor liked last that can go in a new gallery (or playlist). */
export async function likedToStartWith(collectionType: CollectionType): Promise<StartWork[]> {
  const playlist = type(collectionType) === "PLAYLIST";
  const answer = await run((api) => api(LikedQuery, { kind: playlist ? "TRACK" : undefined }));
  if (!answer.ok || !answer.value.me) return [];
  return answer.value.me.likes.edges
    .map(({ node }) => node)
    .filter((n) => n.kind !== "ARTIST")
    .slice(0, 8)
    .map((n) => ({
      kind: n.kind,
      id: n.id,
      title: "name" in n.item ? n.item.name : "title" in n.item ? n.item.title : "",
      image: "image" in n.item ? n.item.image : null,
    }));
}

const CreateMutation = graphql(`
  mutation CreateCollection($input: CreateCollectionInput!) {
    createCollection(input: $input) {
      id
      name
    }
  }
`);

export interface CollectionFields {
  name: string;
  description: string;
  visibility: Visibility;
}

const fields = (f: CollectionFields) => ({
  name: String(f?.name ?? "").trim(),
  description: String(f?.description ?? "").trim() || null,
  visibility: (f?.visibility === "PUBLIC" ? "PUBLIC" : "PRIVATE") as Visibility,
});

/** Makes a gallery (or playlist) holding `works`, in that order. */
export async function createCollection(
  collectionType: CollectionType,
  input: CollectionFields,
  works: Ref[],
): Promise<Outcome<{ id: string; name: string }>> {
  const items = refs(works);
  return run(async (api) => {
    const { createCollection } = await api(CreateMutation, {
      input: { type: type(collectionType), ...fields(input), items },
    });
    return createCollection;
  });
}

const UpdateMutation = graphql(`
  mutation UpdateCollection($id: ID!, $input: UpdateCollectionInput!) {
    updateCollection(id: $id, input: $input) {
      id
    }
  }
`);

/** Renames a collection, describes it again, or makes it public or private. */
export async function updateCollection(
  collectionId: string,
  input: CollectionFields,
): Promise<Outcome<null>> {
  return run(async (api) => {
    await api(UpdateMutation, { id: id(collectionId), input: fields(input) });
    return null;
  });
}

const DeleteMutation = graphql(`
  mutation DeleteCollection($id: ID!) {
    deleteCollection(id: $id)
  }
`);

/** Deletes a collection of the visitor's (the works stay in the catalog, of course). */
export async function deleteCollection(collectionId: string): Promise<Outcome<null>> {
  return run(async (api) => {
    await api(DeleteMutation, { id: id(collectionId) });
    return null;
  });
}

const AddMutation = graphql(`
  mutation AddToCollection($id: ID!, $item: WorkRefInput!) {
    addToCollection(id: $id, item: $item) {
      id
    }
  }
`);
const RemoveMutation = graphql(`
  mutation RemoveFromCollection($id: ID!, $item: WorkRefInput!) {
    removeFromCollection(id: $id, item: $item) {
      id
    }
  }
`);
const HasQuery = graphql(`
  query CollectionHas($id: ID!, $item: WorkRefInput!) {
    collection(id: $id) {
      has(item: $item)
    }
  }
`);

/** Puts the works in a collection (those not in it yet), or takes them all out. */
export async function setInCollection(
  collectionId: string,
  works: Ref[],
  inside: boolean,
): Promise<Outcome<null>> {
  const items = refs(works);
  const target = id(collectionId);
  return run(async (api) => {
    for (const item of items) {
      const { collection } = await api(HasQuery, { id: target, item });
      if (collection.has === inside) continue;
      if (inside) await api(AddMutation, { id: target, item });
      else await api(RemoveMutation, { id: target, item });
    }
    return null;
  });
}

const MoveMutation = graphql(`
  mutation MoveInCollection($id: ID!, $item: WorkRefInput!, $position: Int!) {
    moveInCollection(id: $id, item: $item, position: $position) {
      id
    }
  }
`);

/** Moves a work to a place (0 is first) in a collection of the visitor's. */
export async function moveInCollection(
  collectionId: string,
  work: Ref,
  position: number,
): Promise<Outcome<null>> {
  const [item] = refs([work]);
  if (!item || !Number.isInteger(position) || position < 0) return { ok: false, error: "No such place." };
  return run(async (api) => {
    await api(MoveMutation, { id: id(collectionId), item, position });
    return null;
  });
}

const LikeCollectionMutation = graphql(`
  mutation LikeCollection($id: ID!) {
    likeCollection(id: $id) {
      likes
      liked
    }
  }
`);
const UnlikeCollectionMutation = graphql(`
  mutation UnlikeCollection($id: ID!) {
    unlikeCollection(id: $id) {
      likes
      liked
    }
  }
`);

/** Likes someone's public gallery or playlist, or takes the like back. */
export async function likeCollection(
  collectionId: string,
  on: boolean,
): Promise<Outcome<{ likes: number; liked: boolean }>> {
  return run(async (api) =>
    on
      ? (await api(LikeCollectionMutation, { id: id(collectionId) })).likeCollection
      : (await api(UnlikeCollectionMutation, { id: id(collectionId) })).unlikeCollection,
  );
}

const LISTED_KINDS = ["PAINTING", "TRACK", "POEM", "NOVEL"] as const;

/**
 * Works of a gallery for the browser as it scrolls, or to show again after an edit: `first` after
 * skipping `offset`, of the kinds given (all when null). Null when they can't be had.
 */
export async function galleryItems(
  id: string,
  kinds: readonly string[] | null,
  offset: number,
  first: number,
): Promise<CollectionEntryFragment[] | null> {
  const sane =
    typeof id === "string" &&
    UUID.test(id) &&
    Number.isInteger(offset) &&
    Number.isInteger(first) &&
    offset >= 0 &&
    first >= 1 &&
    offset + first <= ALL_ITEMS &&
    (kinds === null ||
      (Array.isArray(kinds) && kinds.every((k) => (LISTED_KINDS as readonly unknown[]).includes(k))));
  if (!sane) return null;
  try {
    return await getCollectionItems(id, kinds as WorkKind[] | null, first, offset);
  } catch {
    return null;
  }
}
