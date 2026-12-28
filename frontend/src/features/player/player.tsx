"use client";

import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CloseIcon, PauseIcon, PlayIcon } from "@/components/icons";

export interface PlayerTrack {
  id: string;
  slug: string;
  title: string;
  artist?: string;
  url: string;
  durationMs?: number | null;
}

interface PlayerState {
  track: PlayerTrack | null;
  playing: boolean;
  /** Seconds into the track. */
  time: number;
  /** Seconds, once the audio knows. */
  duration: number;
  /** The tracks "next" and "previous" step through. */
  queue: PlayerTrack[];
}

interface PlayerControls extends PlayerState {
  /** Plays a track, or pauses it when it's the one playing; `queue` is what it was picked from. */
  toggle: (track: PlayerTrack, queue?: PlayerTrack[]) => void;
  pause: () => void;
  seek: (seconds: number) => void;
  step: (by: 1 | -1) => void;
  close: () => void;
}

const PlayerContext = createContext<PlayerControls | null>(null);

export function usePlayer(): PlayerControls {
  const player = useContext(PlayerContext);
  if (!player) throw new Error("usePlayer needs a PlayerProvider");
  return player;
}

/**
 * One audio element for the whole app, in the root layout: music keeps playing while you move
 * between pages.
 */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<PlayerState>({
    track: null,
    playing: false,
    time: 0,
    duration: 0,
    queue: [],
  });

  const play = useCallback((track: PlayerTrack, queue: PlayerTrack[]) => {
    const el = audio.current;
    if (!el) return;
    if (el.dataset.slug !== track.slug) {
      el.src = track.url;
      el.dataset.slug = track.slug;
    }
    setState((s) => ({
      ...s,
      track,
      queue: queue.length ? queue : [track],
      duration: (track.durationMs ?? 0) / 1000,
    }));
    void el.play().catch(() => setState((s) => ({ ...s, playing: false })));
  }, []);

  const controls = useMemo<PlayerControls>(
    () => ({
      ...state,
      toggle: (track, queue = []) => {
        if (state.track?.slug === track.slug && state.playing) audio.current?.pause();
        else play(track, queue);
      },
      pause: () => audio.current?.pause(),
      seek: (seconds) => {
        if (audio.current) audio.current.currentTime = seconds;
      },
      step: (by) => {
        const at = state.queue.findIndex((t) => t.slug === state.track?.slug);
        const next = state.queue[at + by];
        if (next) play(next, state.queue);
      },
      close: () => {
        audio.current?.pause();
        setState((s) => ({ ...s, track: null, time: 0 }));
      },
    }),
    [state, play],
  );

  // At the end of a track, the next one in the queue.
  const onEnded = useEffectEvent(() => controls.step(1));

  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    const on = (type: string, fn: () => void) => {
      el.addEventListener(type, fn);
      return () => el.removeEventListener(type, fn);
    };
    const offs = [
      on("play", () => setState((s) => ({ ...s, playing: true }))),
      on("pause", () => setState((s) => ({ ...s, playing: false }))),
      on("timeupdate", () => setState((s) => ({ ...s, time: el.currentTime }))),
      on("loadedmetadata", () =>
        setState((s) => ({ ...s, duration: Number.isFinite(el.duration) ? el.duration : s.duration })),
      ),
      on("ended", () => onEnded()),
    ];
    return () => offs.forEach((off) => off());
  }, []);

  return (
    <PlayerContext.Provider value={controls}>
      {children}
      <audio ref={audio} preload="none" />
      <NowPlayingBar />
    </PlayerContext.Provider>
  );
}

/** A small bar while something plays, so it can be paused from any page. */
function NowPlayingBar() {
  const { track, playing, toggle, close } = usePlayer();
  if (!track) return null;
  return (
    <div className="fixed right-6 bottom-6 z-40 flex max-w-[min(420px,calc(100vw-48px))] items-center gap-3 rounded-full border border-line bg-surface py-1.5 pr-2 pl-1.5 shadow-pop">
      <button
        type="button"
        onClick={() => toggle(track)}
        aria-label={playing ? "Pause" : "Play"}
        className="flex size-10 flex-none items-center justify-center rounded-full bg-ink text-surface"
      >
        {playing ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
      </button>
      <Link href="/music" className="min-w-0 text-sm">
        <span className="block truncate font-medium">{track.title}</span>
        {track.artist && <span className="block truncate text-xs text-subtle">{track.artist}</span>}
      </Link>
      <button
        type="button"
        onClick={close}
        aria-label="Stop and close"
        className="flex size-9 flex-none items-center justify-center rounded-full text-subtle"
      >
        <CloseIcon />
      </button>
    </div>
  );
}
