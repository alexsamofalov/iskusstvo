"use client";

import { useCallback } from "react";
import { InfiniteEnd, useInfinite } from "@/components/infinite";
import { LikeButton } from "@/components/work-state";
import { tileQueue, WorkTile } from "@/features/collections/work-tile";
import type { ReadingLength } from "@/gql/graphql";
import { moreForYou } from "./for-you.actions";
import type { FeedWork } from "./for-you.data";

const NOUN: Record<FeedWork["kind"], string> = {
  PAINTING: "painting",
  TRACK: "piece",
  POEM: "poem",
  NOVEL: "novel",
  ARTIST: "artist",
};

const MARK =
  "inline-flex min-h-9 items-center gap-1.5 self-start rounded-full text-[13px] font-medium text-muted hover:text-ink aria-pressed:text-accent";

const workKey = (w: FeedWork) => `${w.kind}:${w.id}`;

/**
 * The works of the feed, and more as the reader nears the end. A work already shown is not shown
 * again (a like between two pages can reorder what comes next).
 */
export function ForYouFeed({
  first,
  next,
  length,
}: {
  first: FeedWork[];
  next: string | null;
  /** Its novels as long to read as this. */
  length?: ReadingLength;
}) {
  const load = useCallback((after: string) => moreForYou(after, length), [length]);
  const feed = useInfinite({ first, next, load, key: workKey });
  const queue = tileQueue(feed.items.map((w) => w.item));
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-x-7 gap-y-10">
        {feed.items.map((w) => (
          <WorkTile
            key={workKey(w)}
            item={w.item}
            queue={queue}
            footer={
              <LikeButton
                work={{ kind: w.kind, id: w.id }}
                noun={NOUN[w.kind]}
                iconSize={15}
                className={MARK}
              />
            }
          />
        ))}
      </div>
      <InfiniteEnd
        end={feed.end}
        state={feed.state}
        more={() => void feed.more()}
        done={feed.next === null}
      />
    </>
  );
}
