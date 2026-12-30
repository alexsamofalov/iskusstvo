"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BookmarkIcon, ChevronLeftIcon, CloseIcon, FocusIcon, ListIcon } from "@/components/icons";
import type { Outline } from "@/lib/epub/epub";
import { ContentsDrawer, type ReaderBook } from "./contents-drawer";
import { bookmarkAt, bookmarksKey, newerPlace, parseBookmarks, parsePlace, placeKey, toggleBookmark, type Place } from "./marks";
import { saveReadingPlace, setBookRead, type ReadingAnswer } from "./reading.actions";
import type { SyncedPlace } from "./reading.data";
import { SettingsPanel } from "./settings-panel";
import { applyReaderSettings, parseSettings, SETTINGS_KEY, type ReaderSettings } from "./settings";
import { readStored, useStored } from "./storage";

/** Sets the reader's paper and type before the first paint, from what the reader saved. */
export const READER_SCRIPT = `try{(${applyReaderSettings.toString()})(document.getElementById("reader"),localStorage.getItem(${JSON.stringify(SETTINGS_KEY)}),document.documentElement.dataset.theme==="night")}catch(e){}`;

const TOOL = "inline-flex size-11 items-center justify-center rounded-full";

/** A signed-in reader's place goes to their account this long after they stop moving. */
const SEND_AFTER_MS = 5000;

/** How far down the page the reader is, 0–1. */
function scrolled(): number {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  return max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 1;
}

function scrollTo(at: number) {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  window.scrollTo({ top: at * max });
}

/**
 * The reader around a chapter: toolbar, progress, contents, settings, bookmarks and focus.
 * The chapter itself is rendered on the server and passed in as children.
 */
export function ReaderShell({
  book,
  bookId,
  outline,
  chapter,
  explicit,
  synced,
  children,
}: {
  book: ReaderBook;
  bookId: string;
  outline: Outline;
  chapter: number;
  /** The URL named the chapter; without it the reader goes back to where it left off. */
  explicit: boolean;
  /** A signed-in reader's place as their account keeps it: it wins when read later. */
  synced: Promise<SyncedPlace>;
  children: ReactNode;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const root = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState<"none" | "settings" | "contents">("none");
  const [focus, setFocus] = useState(false);
  const [at, setAt] = useState(0);
  const [rawSettings, saveSettings] = useStored(SETTINGS_KEY, (raw) => raw);
  const settings = parseSettings(rawSettings);
  const [, savePlace] = useStored(placeKey(book.slug), parsePlace);
  const [bookmarks, saveBookmarks] = useStored(bookmarksKey(book.slug), parseBookmarks);
  const count = outline.chapters.length;
  const title = outline.chapters[chapter]?.title ?? "";
  const here: Place = { chapter, at };
  const marked = bookmarkAt(bookmarks, here) !== undefined;

  const change = (next: Partial<ReaderSettings>) => saveSettings({ ...settings, ...next } as never);

  // The account's side: known once `synced` answers. Until then nothing is sent, so opening the
  // book at the top of a chapter never goes over a place read further on another device.
  const [member, setMember] = useState(false);
  const [finished, setFinished] = useState(false);
  const ready = useRef(false);
  const pending = useRef<{ chapter: number; at: number; readAt: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const answered = useCallback((answer: ReadingAnswer) => {
    if (typeof answer === "object") setFinished(answer.finished);
    else if (answer === "signed-out") {
      ready.current = false;
      setMember(false);
    }
  }, []);
  const send = useCallback(() => {
    clearTimeout(timer.current);
    const p = pending.current;
    pending.current = null;
    if (!p || !ready.current) return;
    void saveReadingPlace({ bookId, ...p, progress: count ? (p.chapter + p.at) / count : 0 }).then(
      answered,
      () => {},
    );
  }, [bookId, count, answered]);
  const queue = useCallback(
    (place: Place) => {
      if (!ready.current) return;
      pending.current = { ...place, readAt: Date.now() };
      clearTimeout(timer.current);
      timer.current = setTimeout(send, SEND_AFTER_MS);
    },
    [send],
  );
  // Leaving the page (another tab, closing it): send what's waiting now.
  useEffect(() => {
    const away = () => document.visibilityState === "hidden" && send();
    document.addEventListener("visibilitychange", away);
    window.addEventListener("pagehide", send);
    return () => {
      document.removeEventListener("visibilitychange", away);
      window.removeEventListener("pagehide", send);
    };
  }, [send]);

  useEffect(() => {
    if (root.current)
      applyReaderSettings(root.current, rawSettings, document.documentElement.dataset.theme === "night");
  }, [rawSettings]);

  // These read the saved place from storage itself: during hydration the stored values above
  // still read as the server's (nothing saved).
  // Opening the book without a chapter: back to where the reader left off, on this device or,
  // when read there later, another one.
  useEffect(() => {
    let live = true;
    const local = parsePlace(readStored(placeKey(book.slug)));
    const open = (saved: Place | null) => {
      if (!explicit && saved && saved.chapter !== chapter && saved.chapter < count)
        router.replace(`/read/${book.slug}?c=${saved.chapter}&at=${saved.at.toFixed(3)}`);
      else if (saved?.chapter === chapter && !params.has("at") && !window.location.hash)
        scrollTo(saved.at);
    };
    Promise.resolve(synced).then(
      (s) => {
        if (!live) return;
        setMember(s.member);
        setFinished(s.place?.finished ?? false);
        ready.current = s.member;
        const account = newerPlace(local, s.place);
        if (account) {
          savePlace({ chapter: account.chapter, at: account.at, t: account.t });
          open(account);
        } else if (local && local.chapter !== chapter) open(local);
      },
      () => live && open(local),
    );
    return () => {
      live = false;
    };
    // Only when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A bookmark's place, or the saved one, once the chapter is on the page.
  useEffect(() => {
    const wanted = Number(params.get("at"));
    const saved = parsePlace(readStored(placeKey(book.slug)));
    if (params.has("at") && Number.isFinite(wanted)) scrollTo(wanted);
    else if (!window.location.hash && saved?.chapter === chapter) scrollTo(saved.at);
    else if (!window.location.hash) window.scrollTo({ top: 0 });
    // Each chapter once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter]);

  useEffect(() => {
    let saved = 0;
    const on = () => {
      const now = scrolled();
      setAt(now);
      if (Date.now() - saved > 800) {
        saved = Date.now();
        savePlace({ chapter, at: now, t: saved });
        queue({ chapter, at: now });
      }
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => {
      window.removeEventListener("scroll", on);
      // A new chapter: the place in this one goes now.
      send();
    };
  }, [chapter, savePlace, queue, send]);

  async function markRead(read: boolean) {
    setFinished(read);
    const answer = await setBookRead(bookId, read);
    if (typeof answer === "object") setFinished(answer.finished);
    else {
      setFinished(!read);
      answered(answer);
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, select, textarea")) return;
      if (e.key === "Escape") {
        setPanel("none");
        setFocus(false);
      } else if (e.key === "ArrowRight" && chapter < count - 1) {
        router.push(`/read/${book.slug}?c=${chapter + 1}`);
      } else if (e.key === "ArrowLeft" && chapter > 0) {
        router.push(`/read/${book.slug}?c=${chapter - 1}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chapter, count, book.slug, router]);

  const progress = count ? (chapter + at) / count : 0;
  const toggle = (p: "settings" | "contents") => setPanel((now) => (now === p ? "none" : p));

  return (
    <div
      id="reader"
      ref={root}
      // READER_SCRIPT sets its paper and type before React hydrates, on purpose.
      suppressHydrationWarning
      className="min-h-screen bg-[var(--r-bg,var(--page))] text-[var(--r-ink,var(--ink))]"
    >
      <script dangerouslySetInnerHTML={{ __html: READER_SCRIPT }} />
      {!focus && (
        <header className="sticky top-0 z-30 border-b border-[var(--r-line)] bg-[var(--r-bg)]">
          <div className="flex h-16 items-center gap-2 px-5">
            <Link href="/library" className="inline-flex h-11 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium text-[var(--r-muted)]">
              <ChevronLeftIcon />
              Library
            </Link>
            <button
              type="button"
              onClick={() => toggle("contents")}
              aria-label="Contents"
              aria-expanded={panel === "contents"}
              className={`${TOOL} ${panel === "contents" ? "bg-[var(--r-soft)]" : ""}`}
            >
              <ListIcon />
            </button>
            <div className="min-w-0 flex-1 text-center">
              <p className="truncate text-sm font-semibold">{book.title}</p>
              <p className="truncate text-xs text-[var(--r-muted)]">
                {[book.author, title].filter(Boolean).join(" · ")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggle("settings")}
              aria-label="Reading settings"
              aria-expanded={panel === "settings"}
              className={`${TOOL} font-literata text-lg ${panel === "settings" ? "bg-[var(--r-soft)]" : ""}`}
            >
              Aa
            </button>
            <button
              type="button"
              aria-label={marked ? "Take away the bookmark here" : "Bookmark this place"}
              aria-pressed={marked}
              onClick={() => saveBookmarks(toggleBookmark(bookmarks, here, title, Date.now()))}
              className={`${TOOL} ${marked ? "text-[var(--r-accent)]" : "text-[var(--r-muted)]"}`}
            >
              <BookmarkIcon fill={marked ? "currentColor" : "none"} />
            </button>
            <button
              type="button"
              onClick={() => {
                setPanel("none");
                setFocus(true);
              }}
              className="ml-1 hidden h-11 items-center gap-2 rounded-full border border-[var(--r-line)] px-4 text-sm font-medium sm:inline-flex"
            >
              <FocusIcon />
              Focus
            </button>
          </div>
          <div className="h-[3px] bg-[var(--r-line)]" role="progressbar" aria-label="Through the book" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-[var(--r-accent)] transition-[width]" style={{ width: `${progress * 100}%` }} />
          </div>
        </header>
      )}
      {focus && (
        <button
          type="button"
          onClick={() => setFocus(false)}
          className="fixed top-4 right-4 z-30 inline-flex h-10 items-center gap-2 rounded-full border border-[var(--r-line)] bg-[var(--r-bg)] px-4 text-sm text-[var(--r-muted)] opacity-40 transition-opacity hover:opacity-100 focus-visible:opacity-100"
        >
          <CloseIcon />
          Leave focus
        </button>
      )}
      {panel === "contents" && !focus && (
        <ContentsDrawer
          book={book}
          outline={outline}
          chapter={chapter}
          progress={progress}
          chapterAt={at}
          bookmarks={bookmarks}
          close={() => setPanel("none")}
        />
      )}
      {panel === "settings" && !focus && (
        <SettingsPanel settings={settings} change={change} close={() => setPanel("none")} />
      )}
      <main className={`px-6 pb-24 ${focus ? "pt-[120px]" : "pt-[88px]"}`}>
        <article className="mx-auto" style={{ maxWidth: "var(--r-measure, 660px)" }}>
          <p className="mb-14 text-center text-[13px] font-medium tracking-[0.18em] text-[var(--r-muted)] uppercase after:mx-auto after:mt-5 after:block after:h-px after:w-11 after:bg-[var(--r-muted)] after:content-['']">
            {title}
          </p>
          {children}
          <nav aria-label="Chapters" className="mt-20 flex justify-between gap-4 border-t border-[var(--r-line)] pt-6 font-sans text-sm">
            {chapter > 0 ? (
              <Link href={`/read/${book.slug}?c=${chapter - 1}`} className="min-w-0 text-[var(--r-muted)]">
                ← {outline.chapters[chapter - 1]?.title}
              </Link>
            ) : (
              <span />
            )}
            {chapter < count - 1 ? (
              <Link href={`/read/${book.slug}?c=${chapter + 1}`} className="min-w-0 text-right font-medium text-[var(--r-accent)]">
                {outline.chapters[chapter + 1]?.title} →
              </Link>
            ) : member ? (
              <span className="flex flex-wrap items-center justify-end gap-3">
                <span className="text-[var(--r-muted)]">{finished ? "Finished" : "The end"}</span>
                <button
                  type="button"
                  onClick={() => void markRead(!finished)}
                  aria-pressed={finished}
                  className="inline-flex h-10 items-center rounded-full border border-[var(--r-line)] px-4 font-medium text-[var(--r-accent)]"
                >
                  {finished ? "Mark as unread" : "Mark as read"}
                </button>
              </span>
            ) : (
              <span className="text-[var(--r-muted)]">The end</span>
            )}
          </nav>
        </article>
      </main>
    </div>
  );
}
