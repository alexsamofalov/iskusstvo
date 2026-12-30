"use client";

import Link from "next/link";
import { useCallback } from "react";
import { InfiniteEnd, useInfinite } from "@/components/infinite";
import { Picture } from "@/components/picture";
import type { ShelfNovelFragment } from "@/gql/graphql";
import { readableBook } from "@/lib/books";
import { byline, formatYears } from "@/lib/format";
import { shelfHref, type ShelfFilter } from "./links";
import { moreNovels } from "./shelf.actions";

const slugOf = (n: { slug: string }) => n.slug;

function NovelCard({ novel }: { novel: ShelfNovelFragment }) {
  const book = readableBook(novel);
  const card = (
    <>
      {novel.image ? (
        <Picture image={novel.image} alt="" fit="cover" className="aspect-[2/3] rounded-sm shadow-book" />
      ) : (
        <div className="flex aspect-[2/3] flex-col justify-between rounded-sm border border-line bg-surface p-5 shadow-book">
          <span className="font-display text-[22px] leading-[1.15] font-medium italic">{novel.title}</span>
          <span className="text-xs tracking-[0.08em] text-subtle uppercase">{novel.artists[0]?.name}</span>
        </div>
      )}
      <div className="mt-3">
        <div className="font-display text-xl leading-tight font-semibold">{novel.title}</div>
        <div className="mt-0.5 text-[13px] text-muted">
          {byline(novel.artists[0]?.name, formatYears(novel.year))}
        </div>
      </div>
    </>
  );
  return (
    <li>
      {book ? (
        <Link href={`/read/${book}`} aria-label={`Read ${novel.title}`}>
          {card}
        </Link>
      ) : (
        card
      )}
    </li>
  );
}

/** The novels of a choice, as covers, and more as the reader scrolls. */
export function NovelWall({
  filter,
  first,
  next,
}: {
  filter: ShelfFilter;
  first: ShelfNovelFragment[];
  next: number | null;
}) {
  const { mood, country, century } = filter;
  const load = useCallback(
    (page: number) => moreNovels({ mood, country, century }, page),
    [mood, country, century],
  );
  const wall = useInfinite({ first, next, load, key: slugOf });
  return (
    <>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-6 gap-y-10">
        {wall.items.map((novel) => (
          <NovelCard key={novel.slug} novel={novel} />
        ))}
      </ul>
      <InfiniteEnd
        end={wall.end}
        state={wall.state}
        more={() => void wall.more()}
        done={wall.next === null}
        doneText="That’s every novel here."
        nextHref={wall.next === null ? undefined : shelfHref("/books", filter, {}, wall.next)}
      />
    </>
  );
}
