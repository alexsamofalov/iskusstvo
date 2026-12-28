"use server";

import { graphql } from "@/gql";
import { gqlWith } from "@/lib/api";
import { visitorHeaders } from "@/lib/session";

const SaveMutation = graphql(`
  mutation SaveReadingPlace($input: ReadingPlaceInput!) {
    saveReadingPlace(input: $input) {
      finishedAt
    }
  }
`);
const ReadMutation = graphql(`
  mutation MarkBookRead($bookId: ID!) {
    markBookRead(bookId: $bookId) {
      finishedAt
    }
  }
`);
const UnreadMutation = graphql(`
  mutation MarkBookUnread($bookId: ID!) {
    markBookUnread(bookId: $bookId) {
      finishedAt
    }
  }
`);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unit = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

export type ReadingAnswer = { finished: boolean } | "signed-out" | "failed";

async function run(call: (api: ReturnType<typeof gqlWith>) => Promise<boolean>): Promise<ReadingAnswer> {
  try {
    return { finished: await call(gqlWith(await visitorHeaders())) };
  } catch (error) {
    return /Unauthorized|UNAUTHENTICATED|signed in/i.test(String(error)) ? "signed-out" : "failed";
  }
}

/**
 * Keeps a signed-in reader's place in a book, for their other devices. `readAt` is when they were
 * there: a place sent late (a tab closing) doesn't go back over a newer one.
 */
export async function saveReadingPlace(place: {
  bookId: string;
  chapter: number;
  at: number;
  progress: number;
  readAt: number;
}): Promise<ReadingAnswer> {
  if (!UUID.test(String(place?.bookId)) || !Number.isInteger(place.chapter) || place.chapter < 0)
    return "failed";
  const readAt = Number.isFinite(place.readAt) ? new Date(place.readAt).toISOString() : undefined;
  return run(async (api) => {
    const { saveReadingPlace } = await api(SaveMutation, {
      input: {
        bookId: place.bookId,
        chapter: place.chapter,
        at: unit(place.at),
        progress: unit(place.progress),
        readAt,
      },
    });
    return saveReadingPlace.finishedAt != null;
  });
}

/** Marks a book read, or not read after all. */
export async function setBookRead(bookId: string, read: boolean): Promise<ReadingAnswer> {
  if (!UUID.test(String(bookId))) return "failed";
  return run(async (api) =>
    read
      ? (await api(ReadMutation, { bookId })).markBookRead.finishedAt != null
      : ((await api(UnreadMutation, { bookId })).markBookUnread?.finishedAt ?? null) != null,
  );
}
