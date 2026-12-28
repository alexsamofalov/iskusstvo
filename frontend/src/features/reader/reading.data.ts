import { cookies } from "next/headers";
import { graphql } from "@/gql";
import type { ReadingStatus } from "@/gql/graphql";
import { gqlWith } from "@/lib/api";
import { SESSION_COOKIE, visitorHeaders } from "@/lib/session";

const PlaceQuery = graphql(`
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
`);

/** Where a signed-in reader left a book, as the account keeps it across devices. */
export interface SyncedPlace {
  member: boolean;
  place: { chapter: number; at: number; t: number; finished: boolean } | null;
}

/**
 * The visitor's place in a book. Reads the visitor: never in `'use cache'`. A guest (no session
 * cookie) costs no API call; an API that doesn't answer leaves the reader to this browser's place.
 */
export async function getSyncedPlace(bookId: string): Promise<SyncedPlace> {
  if (!(await cookies()).has(SESSION_COOKIE)) return { member: false, place: null };
  try {
    const data = await gqlWith(await visitorHeaders())(PlaceQuery, { bookId });
    const p = data.readingProgress;
    return {
      member: !!data.me,
      place: p
        ? {
            chapter: p.chapter,
            at: p.at,
            t: new Date(String(p.updatedAt)).getTime(),
            finished: p.finishedAt != null,
          }
        : null,
    };
  } catch {
    return { member: false, place: null };
  }
}

const ReadingQuery = graphql(`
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
`);

/** The books the visitor is reading (last read first), or has finished; null for a guest. */
export async function getReading(status: ReadingStatus, first: number) {
  if (!(await cookies()).has(SESSION_COOKIE)) return null;
  const { me } = await gqlWith(await visitorHeaders())(ReadingQuery, { status, first });
  if (!me) return null;
  return me.reading.map((r) => {
    const novel = r.book.contents.find((c) => c.novel)?.novel;
    return {
      bookId: r.bookId,
      slug: r.book.slug,
      title: novel?.title ?? r.book.title,
      author: novel?.artists.map((a) => a.name).join(", ") || undefined,
      cover: r.book.cover,
      progress: r.progress,
      minutesLeft: r.minutesLeft ?? null,
      finishedAt: r.finishedAt ? String(r.finishedAt) : null,
    };
  });
}

export type ReadingEntry = NonNullable<Awaited<ReturnType<typeof getReading>>>[number];
