"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useInfinite, type InfinitePage } from "./infinite";

/** What a slideshow shows of an item: one picture, its caption, and where it lives. */
export interface Slide {
  key: string;
  src: string | null | undefined;
  alt: string;
  title: string;
  sub?: string;
  /** Its page: "Open" goes there. */
  href: string;
  /** Shown while the picture loads. */
  color?: string | null;
}

/** The seconds a visitor can choose to keep each slide up. */
export const INTERVALS = [3, 5, 8, 10, 15, 30, 60] as const;
const DEFAULT_INTERVAL = 8;
const STORED = "slideshow:interval";
/** How long the controls stay after the visitor last moved, while it plays. */
const CHROME_MS = 2500;
/** Loads the next page this many slides before the end. */
const AHEAD = 3;

function storedInterval(): number {
  try {
    const n = Number(localStorage.getItem(STORED));
    return (INTERVALS as readonly number[]).includes(n) ? n : DEFAULT_INTERVAL;
  } catch {
    return DEFAULT_INTERVAL;
  }
}

interface Source<T, C> {
  first: T[];
  next: C | null;
  load: (cursor: C) => Promise<InfinitePage<T, C> | null>;
  slide: (item: T) => Slide;
}

/**
 * A button that runs a slideshow of `first` and the pages `load` gives after it: one picture
 * at a time on the whole screen, changing every few seconds (the visitor picks how many, and
 * it's remembered), round to the start at the end.
 */
export function SlideshowButton<T, C>({
  className,
  children,
  label = "Slideshow",
  title,
  ...source
}: Source<T, C> & {
  className?: string;
  children: ReactNode;
  label?: string;
  /** The button's name and tooltip, for a face with no words. */
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    button.current?.focus();
  }, []);
  return (
    <>
      <button
        ref={button}
        type="button"
        className={className}
        aria-label={title}
        title={title}
        onClick={() => {
          // Asked for in the click itself: browsers grant the whole screen only then.
          void document.documentElement.requestFullscreen?.().catch(() => {});
          setOpen(true);
        }}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <Slideshow
            {...source}
            label={label}
            onClose={close}
          />,
          document.body,
        )}
    </>
  );
}

function Slideshow<T, C>({
  first,
  next,
  load,
  slide,
  label,
  onClose,
}: Source<T, C> & { label: string; onClose: () => void }) {
  const key = useCallback((item: T) => slide(item).key, [slide]);
  const list = useInfinite({ first, next, load, key });
  const slides = list.items.map(slide).filter((s) => s.src);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [interval, setIntervalSeconds] = useState(storedInterval);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [below, setBelow] = useState<Slide | null>(null);
  const [chrome, setChrome] = useState(true);
  const dialog = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const hide = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touch = useRef<number | null>(null);

  const current = slides[Math.min(index, slides.length - 1)];
  const more = list.next !== null;

  // What `go` reads, kept current without making it change (and restart the timer) each render.
  const latest = useRef({ count: slides.length, current, more, index });
  useEffect(() => {
    latest.current = { count: slides.length, current, more, index };
  });
  const go = useCallback((step: 1 | -1) => {
    const { count, current, more } = latest.current;
    if (!count) return;
    if (current) setBelow(current);
    setIndex((i) => {
      const to = i + step;
      if (to < 0) return more ? 0 : count - 1;
      // At the end: wait for the next page if there is one, else round to the start.
      if (to >= count) return more ? i : 0;
      return to;
    });
  }, []);
  const currentKey = current?.key;

  // The next page, a few slides before the end.
  useEffect(() => {
    if (more && list.state === "idle" && index >= slides.length - AHEAD) void list.more();
  }, [index, slides.length, more, list]);

  // The next slide, once this one is up for its interval.
  useEffect(() => {
    if (!playing || !currentKey || loaded !== currentKey) return;
    let timer: ReturnType<typeof setTimeout>;
    // At the end with a page still coming: try again shortly rather than going round.
    const tick = () => {
      const { index, count, more } = latest.current;
      if (more && index >= count - 1) timer = setTimeout(tick, 500);
      else go(1);
    };
    timer = setTimeout(tick, interval * 1000);
    const progress = bar.current?.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
      duration: interval * 1000,
      easing: "linear",
      fill: "forwards",
    });
    return () => {
      clearTimeout(timer);
      progress?.cancel();
    };
  }, [playing, currentKey, loaded, interval, go]);

  // The picture after this one, fetched ahead.
  useEffect(() => {
    const after = slides[index + 1]?.src;
    if (after) new Image().src = after;
  }, [slides, index]);

  const wake = useCallback(() => {
    setChrome(true);
    clearTimeout(hide.current);
    hide.current = setTimeout(() => setChrome(false), CHROME_MS);
  }, []);

  useEffect(() => {
    dialog.current?.focus();
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // The controls start shown; they go after a while, like after any movement.
    hide.current = setTimeout(() => setChrome(false), CHROME_MS);
    // Leaving the whole screen (Esc there never reaches the page) ends the show too.
    const left = () => !document.fullscreenElement && onClose();
    const entered = () => document.addEventListener("fullscreenchange", left);
    if (document.fullscreenElement) entered();
    else document.addEventListener("fullscreenchange", entered, { once: true });
    return () => {
      document.body.style.overflow = scroll;
      clearTimeout(hide.current);
      document.removeEventListener("fullscreenchange", entered);
      document.removeEventListener("fullscreenchange", left);
    };
  }, [onClose]);

  const choose = (seconds: number) => {
    setIntervalSeconds(seconds);
    try {
      localStorage.setItem(STORED, String(seconds));
    } catch {}
  };

  const shown = chrome || !playing;
  const control =
    "flex size-11 items-center justify-center rounded-full text-white/85 hover:bg-white/10 hover:text-white";

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      className={`fixed inset-0 z-[100] bg-black text-white outline-none ${shown ? "" : "cursor-none"}`}
      onMouseMove={wake}
      onKeyDown={(e) => {
        wake();
        if (e.key === "Escape") onClose();
        else if (e.key === "ArrowRight") go(1);
        else if (e.key === "ArrowLeft") go(-1);
        else if (e.key === " " && !(e.target instanceof HTMLSelectElement)) {
          e.preventDefault();
          setPlaying((p) => !p);
        } else return;
      }}
      onTouchStart={(e) => {
        touch.current = e.touches[0]?.clientX ?? null;
        wake();
      }}
      onTouchEnd={(e) => {
        const from = touch.current;
        const to = e.changedTouches[0]?.clientX;
        touch.current = null;
        if (from === null || to === undefined || Math.abs(to - from) < 50) return;
        go(to < from ? 1 : -1);
      }}
    >
      <div className="absolute inset-0 flex items-center justify-center p-4 sm:p-10">
        {below && below.key !== current?.key && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={below.key}
            src={below.src!}
            alt=""
            aria-hidden="true"
            // Fades out as the new picture fades in (once it's loaded), then goes.
            onTransitionEnd={() => setBelow(null)}
            className={`absolute inset-4 m-auto max-h-[calc(100%-2rem)] max-w-[calc(100%-2rem)] object-contain transition-opacity duration-700 sm:inset-10 sm:max-h-[calc(100%-5rem)] sm:max-w-[calc(100%-5rem)] ${loaded === current?.key ? "opacity-0" : "opacity-100"}`}
          />
        )}
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={current.key}
            src={current.src!}
            alt={current.alt}
            onLoad={() => setLoaded(current.key)}
            onError={() => setLoaded(current.key)}
            className={`relative max-h-full max-w-full object-contain transition-opacity duration-700 ${loaded === current.key ? "opacity-100" : "opacity-0"}`}
          />
        ) : (
          <p className="text-white/60">{list.state === "loading" ? "Loading…" : "Nothing to show."}</p>
        )}
      </div>

      <div className="absolute inset-x-0 top-0 h-0.5 bg-white/10">
        <div ref={bar} className="h-full origin-left scale-x-0 bg-white/70" />
      </div>

      <div
        className={`absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 bg-gradient-to-t from-black/80 to-transparent px-4 pt-16 pb-4 transition-opacity duration-300 sm:px-8 sm:pb-6 ${shown ? "opacity-100" : "pointer-events-none opacity-0"}`}
      >
        {current && (
          <div className="min-w-0 flex-[1_1_280px]" aria-live="polite">
            <p className="truncate font-display text-xl sm:text-2xl">{current.title}</p>
            <p className="truncate text-sm text-white/65">
              {current.sub}
              {current.sub ? " · " : ""}
              {index + 1} / {slides.length}
              {more ? "+" : ""} ·{" "}
              <Link href={current.href} onClick={onClose} className="text-white/85 underline-offset-2 hover:underline">
                Open
              </Link>
            </p>
          </div>
        )}
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Previous" className={control} onClick={() => go(-1)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={playing ? "Pause" : "Play"}
            className={control}
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M7 5v14l12-7z" />
              </svg>
            )}
          </button>
          <button type="button" aria-label="Next" className={control} onClick={() => go(1)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M9 5l7 7-7 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <label className="ml-2 flex items-center gap-2 text-sm text-white/65">
            <span className="hidden sm:inline">Every</span>
            <select
              value={interval}
              onChange={(e) => choose(Number(e.target.value))}
              aria-label="Seconds per slide"
              className="h-9 rounded-full border border-white/25 bg-black/60 px-2.5 text-sm text-white"
            >
              {INTERVALS.map((s) => (
                <option key={s} value={s}>
                  {s} s
                </option>
              ))}
            </select>
          </label>
          <button type="button" aria-label="Close the slideshow" className={`${control} ml-2`} onClick={onClose}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
