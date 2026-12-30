"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** A page as a loader answers it: its items, and the cursor for the one after (null at the end). */
export interface InfinitePage<T, C> {
  items: T[];
  next: C | null;
}

/** Loads the next page this far before the end of the list comes into view. */
const AHEAD = "1200px 0px";

/**
 * A list that loads its next page as the reader nears its end. `load` is usually a server
 * function, and answers null when the page can't be had (then `retry`). Each page is kept apart
 * (`pages`), for layouts that mustn't reflow what's shown (masonry columns); an item already
 * shown is left out of later pages, by `key`.
 */
export function useInfinite<T, C>({
  first,
  next: firstNext,
  load,
  key,
}: {
  first: T[];
  next: C | null;
  load: (cursor: C) => Promise<InfinitePage<T, C> | null>;
  key: (item: T) => string;
}) {
  const [pages, setPages] = useState<T[][]>([first]);
  const [next, setNext] = useState(firstNext);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const busy = useRef(false);
  const end = useRef<HTMLDivElement>(null);

  const more = useCallback(async () => {
    if (next === null || busy.current) return;
    busy.current = true;
    setState("loading");
    const page = await load(next).catch(() => null);
    busy.current = false;
    if (!page) return setState("failed");
    setPages((shown) => {
      const seen = new Set(shown.flat().map(key));
      const fresh = page.items.filter((item) => !seen.has(key(item)));
      return fresh.length ? [...shown, fresh] : shown;
    });
    setNext(page.next);
    setState("idle");
  }, [next, load, key]);

  useEffect(() => {
    const target = end.current;
    if (!target || next === null || state !== "idle") return;
    const watcher = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && void more(),
      { rootMargin: AHEAD },
    );
    watcher.observe(target);
    return () => watcher.disconnect();
  }, [next, state, more]);

  /** Starts the list again from these items (what's shown changed elsewhere). */
  const reset = useCallback((items: T[], cursor: C | null) => {
    setPages([items]);
    setNext(cursor);
    setState("idle");
  }, []);

  return { pages, items: pages.flat(), next, state, more, reset, end };
}

/**
 * The end of an endless list: what it's doing, "Try again" when a page failed, and a link to
 * the next page for a reader without JavaScript (and for search engines), which loads it here
 * instead when clicked.
 */
export function InfiniteEnd({
  end,
  state,
  more,
  done,
  nextHref,
  doneText = "That’s all for now.",
}: {
  end: RefObject<HTMLDivElement | null>;
  state: "idle" | "loading" | "failed";
  more: () => void;
  done: boolean;
  nextHref?: string;
  doneText?: string;
}) {
  const button =
    "inline-flex h-11 items-center rounded-full border border-line-strong px-6 text-sm font-medium hover:border-ink";
  return (
    <div ref={end} className="flex min-h-24 items-center justify-center pt-10" aria-live="polite">
      {state === "loading" ? (
        <span className="text-sm text-muted">Loading more…</span>
      ) : state === "failed" ? (
        <button type="button" onClick={more} className={button}>
          Couldn’t load more. Try again
        </button>
      ) : done ? (
        <span className="text-sm text-muted">{doneText}</span>
      ) : nextHref ? (
        <Link
          href={nextHref}
          rel="next"
          scroll={false}
          onClick={(e) => {
            e.preventDefault();
            more();
          }}
          className={button}
        >
          Show more
        </Link>
      ) : null}
    </div>
  );
}
