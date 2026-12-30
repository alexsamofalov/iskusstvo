"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Outline } from "@/lib/epub/epub";
import type { Bookmark } from "./marks";

export interface ReaderBook {
  slug: string;
  title: string;
  author?: string;
  years?: string;
  cover?: string | null;
}

/** The book, how far through it the reader is, and its contents or bookmarks. */
export function ContentsDrawer({
  book,
  outline,
  chapter,
  progress,
  chapterAt,
  bookmarks,
  close,
}: {
  book: ReaderBook;
  outline: Outline;
  chapter: number;
  /** Through the whole book, 0–1. */
  progress: number;
  /** Through this chapter, 0–1. */
  chapterAt: number;
  bookmarks: Bookmark[];
  close: () => void;
}) {
  const [tab, setTab] = useState<"contents" | "bookmarks">("contents");
  const list = useRef<HTMLDivElement>(null);
  // Open at the chapter being read, however long the contents are.
  useEffect(() => {
    if (tab === "contents")
      list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "center" });
  }, [tab]);
  // Without a table of contents, every chapter stands for itself.
  const entries = outline.toc.length
    ? outline.toc
    : outline.chapters.map((c, i) => ({ label: c.title, chapter: i, fragment: undefined, depth: 0 }));
  const tabClass = (on: boolean) =>
    `border-b-2 px-3 py-2.5 text-sm font-medium ${on ? "border-[var(--r-ink)]" : "border-transparent text-[var(--r-muted)]"}`;
  return (
    <aside
      aria-label="Contents"
      className="fixed top-[65px] bottom-0 left-0 z-20 flex w-[360px] max-w-full flex-col border-r border-[var(--r-line)] bg-[var(--r-panel)]"
    >
      <div className="flex gap-4 border-b border-[var(--r-line)] p-6">
        {book.cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={book.cover} alt="" className="h-20 w-14 flex-none rounded-sm object-cover shadow-sm" />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-display text-2xl leading-tight font-medium">{book.title}</p>
          <p className="mt-1 text-[13px] text-[var(--r-muted)]">
            {[book.author, book.years].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-3 h-[3px] rounded bg-[var(--r-line)]" aria-label={`${Math.round(progress * 100)}% read`}>
            <div className="h-full rounded bg-[var(--r-ink)]" style={{ width: `${progress * 100}%` }} />
          </div>
        </div>
      </div>
      <div role="tablist" className="flex gap-1 border-b border-[var(--r-line)] px-4">
        <button type="button" role="tab" aria-selected={tab === "contents"} onClick={() => setTab("contents")} className={tabClass(tab === "contents")}>
          Contents
        </button>
        <button type="button" role="tab" aria-selected={tab === "bookmarks"} onClick={() => setTab("bookmarks")} className={tabClass(tab === "bookmarks")}>
          Bookmarks{bookmarks.length ? ` · ${bookmarks.length}` : ""}
        </button>
      </div>
      <div ref={list} className="flex-1 overflow-y-auto p-2">
        {tab === "contents" ? (
          <ol>
            {entries.map((e, i) => {
              // A chapter's first line stands for it: marked when reading it, with its minutes.
              const first = entries.findIndex((x) => x.chapter === e.chapter) === i;
              const current = first && e.chapter === chapter;
              const meta = current
                ? `Reading · ${Math.round(chapterAt * 100)}%`
                : first && e.depth === 0
                  ? e.chapter < chapter
                    ? "Read"
                    : `${outline.chapters[e.chapter]?.minutes ?? 1} min`
                  : undefined;
              return (
                <li key={i}>
                  <Link
                    href={`/read/${book.slug}?c=${e.chapter}${e.fragment ? `#${e.fragment}` : ""}`}
                    onClick={close}
                    aria-current={current ? "page" : undefined}
                    className={`flex items-baseline justify-between gap-3 rounded-lg py-3 pr-3 text-[15px] ${current ? "bg-[var(--r-soft)]" : ""}`}
                    style={{ paddingLeft: 12 + e.depth * 16 }}
                  >
                    <span className="min-w-0">{e.label}</span>
                    {meta && <span className="flex-none text-xs text-[var(--r-muted)]">{meta}</span>}
                  </Link>
                </li>
              );
            })}
          </ol>
        ) : bookmarks.length ? (
          <ol>
            {bookmarks.map((b) => (
              <li key={`${b.chapter}:${b.at}`}>
                <Link
                  href={`/read/${book.slug}?c=${b.chapter}&at=${b.at.toFixed(3)}`}
                  onClick={close}
                  className="flex items-baseline justify-between gap-3 rounded-lg px-3 py-3 text-[15px]"
                >
                  <span className="min-w-0">{b.title}</span>
                  <span className="flex-none text-xs text-[var(--r-muted)]">{Math.round(b.at * 100)}%</span>
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="p-4 text-sm text-[var(--r-muted)]">
            No bookmarks yet. The bookmark button in the toolbar marks where you are.
          </p>
        )}
      </div>
    </aside>
  );
}
