"use client";

import { useEffect, useRef, useState } from "react";
import { LikeButton } from "@/components/work-state";
import { tileQueue, WorkTile } from "@/features/collections/work-tile";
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

/** Loads the next page this far before the end comes into view. */
const AHEAD = "1200px 0px";

/**
 * The works of the feed, and more as the reader nears the end. A work already shown is not shown
 * again (a like between two pages can reorder what comes next).
 */
export function ForYouFeed({ first, next: firstNext }: { first: FeedWork[]; next: string | null }) {
  const [works, setWorks] = useState(first);
  const [next, setNext] = useState(firstNext);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const end = useRef<HTMLDivElement>(null);
  const loading = useRef(false);

  async function load() {
    if (!next || loading.current) return;
    loading.current = true;
    setState("loading");
    const page = await moreForYou(next);
    loading.current = false;
    if (!page) return setState("failed");
    setWorks((shown) => {
      const seen = new Set(shown.map((w) => `${w.kind}:${w.id}`));
      return [...shown, ...page.items.filter((w) => !seen.has(`${w.kind}:${w.id}`))];
    });
    setNext(page.next);
    setState("idle");
  }

  useEffect(() => {
    const target = end.current;
    if (!target || !next || state === "failed") return;
    const watcher = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && void load(),
      { rootMargin: AHEAD },
    );
    watcher.observe(target);
    return () => watcher.disconnect();
    // `load` reads the latest `next` itself; watch again when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next, state]);

  const queue = tileQueue(works.map((w) => w.item));
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-x-7 gap-y-10">
        {works.map((w) => (
          <WorkTile
            key={`${w.kind}:${w.id}`}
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
      <div ref={end} className="flex min-h-24 items-center justify-center pt-10" aria-live="polite">
        {state === "loading" && <span className="text-sm text-muted">Finding more…</span>}
        {state === "failed" && (
          <button
            type="button"
            onClick={() => void load()}
            className="h-11 rounded-full border border-line-strong px-6 text-sm font-medium hover:border-ink"
          >
            Couldn’t load more. Try again
          </button>
        )}
        {!next && <span className="text-sm text-muted">That’s all for now.</span>}
      </div>
    </>
  );
}
