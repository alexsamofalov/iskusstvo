"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { loadWorkStates, setWorkMark, type WorkRef, type WorkState } from "@/lib/work-states";
import { useAskForAccount } from "./accounts";
import { BookmarkIcon, HeartIcon } from "./icons";

export type { WorkRef, WorkState } from "@/lib/work-states";

const key = (ref: WorkRef) => `${ref.kind}:${ref.id}`;

/** Asks for the items every button on a page wants in one call, this long after the first. */
const BATCH_MS = 40;

/**
 * Like counts and the visitor's likes and saves, for every button on the page: loaded in
 * batches through a server function, kept across pages, and changed at once on a click (put
 * back if the server says no). A different visitor in an answer (signed in or out) starts over.
 */
class WorkStateStore {
  private states = new Map<string, WorkState>();
  private wanted = new Map<string, WorkRef>();
  private queued = new Map<string, WorkRef>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();
  /** Who the states are for: undefined until the first answer, null for a guest. */
  viewer: string | null | undefined = undefined;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get = (ref: WorkRef) => this.states.get(key(ref));

  private emit() {
    for (const listener of this.listeners) listener();
  }

  want(ref: WorkRef) {
    const k = key(ref);
    this.wanted.set(k, ref);
    if (this.states.has(k) || this.queued.has(k)) return;
    this.queued.set(k, ref);
    this.timer ??= setTimeout(() => void this.flush(), BATCH_MS);
  }

  private async flush() {
    this.timer = null;
    const refs = [...this.queued.values()];
    this.queued.clear();
    for (let i = 0; i < refs.length; i += 200) {
      const { viewer, states } = await loadWorkStates(refs.slice(i, i + 200)).catch(() => ({
        viewer: this.viewer ?? null,
        states: [],
      }));
      if (this.viewer !== undefined && viewer !== this.viewer) {
        // Someone signed in or out: what we knew was someone else's.
        this.viewer = viewer;
        this.states.clear();
        for (const ref of this.wanted.values()) this.want(ref);
        this.emit();
        return;
      }
      this.viewer = viewer;
      for (const s of states)
        this.states.set(key(s), {
          likes: s.likes,
          liked: s.liked,
          favorited: s.favorited,
        });
      this.emit();
    }
  }

  set(ref: WorkRef, state: WorkState) {
    this.states.set(key(ref), state);
    this.emit();
  }

  /** Who the page is for now: someone else than the states were loaded for starts them over. */
  setViewer(viewer: string | null) {
    if (this.viewer === undefined || this.viewer === viewer) return;
    this.reset();
  }

  /** Forget everything: after signing in or out on this page. */
  reset() {
    this.viewer = undefined;
    this.states.clear();
    for (const ref of this.wanted.values()) this.want(ref);
    this.emit();
  }
}

const StoreContext = createContext<WorkStateStore | null>(null);

export function WorkStateProvider({
  viewer,
  children,
}: {
  /** Who is signed in (null for a guest): a new one after signing in or out resets the states. */
  viewer: Promise<string | null>;
  children: ReactNode;
}) {
  const [store] = useState(() => new WorkStateStore());
  useEffect(() => {
    let live = true;
    // From the server it arrives as React's thenable: Promise.resolve makes it a full promise.
    Promise.resolve(viewer)
      .then((id) => live && store.setViewer(id))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [store, viewer]);
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

function useStore(): WorkStateStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error("WorkStateProvider is missing");
  return store;
}

/** An item's like count and the visitor's marks; undefined until loaded. */
export function useWorkState(ref: WorkRef): WorkState | undefined {
  const store = useStore();
  const { kind, id } = ref;
  useEffect(() => store.want({ kind, id }), [store, kind, id]);
  return useSyncExternalStore(
    store.subscribe,
    () => store.get({ kind, id }),
    () => undefined,
  );
}

/** Toggles a like or a save at once; a guest is asked to sign in instead. */
export function useToggleMark(ref: WorkRef, mark: "like" | "favorite", question: string) {
  const store = useStore();
  const ask = useAskForAccount();
  const state = useWorkState(ref);
  return async () => {
    if (store.viewer === null) return ask(question);
    // Not loaded yet: a click this early waits for the next.
    if (!state) return;
    const on = mark === "like" ? !state.liked : !state.favorited;
    store.set(
      ref,
      mark === "like"
        ? {
            ...state,
            liked: on,
            likes: Math.max(0, state.likes + (on ? 1 : -1)),
          }
        : { ...state, favorited: on },
    );
    const result = await setWorkMark(ref, mark, on);
    if (typeof result === "object") return store.set(ref, result);
    store.set(ref, state);
    if (result === "signed-out") {
      store.reset();
      ask(question);
    }
  };
}

const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** "Like" with a heart, and the count once anyone likes it. */
export function LikeButton({
  work,
  noun,
  className,
  iconSize,
  label = "Like",
}: {
  work: WorkRef;
  noun: string;
  className?: string;
  iconSize?: number;
  /** Shown when nobody likes it yet; the count replaces it. */
  label?: string;
}) {
  const state = useWorkState(work);
  const toggle = useToggleMark(work, "like", `Like this ${noun}?`);
  const liked = state?.liked ?? false;
  return (
    <button
      type="button"
      onClick={() => void toggle()}
      aria-pressed={liked}
      aria-label={liked ? `Unlike this ${noun}` : `Like this ${noun}`}
      className={className}
    >
      <HeartIcon size={iconSize} filled={liked} />
      <span className="tabular-nums">
        {state && state.likes > 0 ? compact.format(state.likes) : label}
      </span>
    </button>
  );
}

/** "Save" to your favorites with a bookmark; "Saved" once it is. */
export function SaveButton({
  work,
  noun,
  className,
  iconSize,
}: {
  work: WorkRef;
  noun: string;
  className?: string;
  iconSize?: number;
}) {
  const state = useWorkState(work);
  const toggle = useToggleMark(work, "favorite", `Save this ${noun}?`);
  const saved = state?.favorited ?? false;
  return (
    <button
      type="button"
      onClick={() => void toggle()}
      aria-pressed={saved}
      aria-label={
        saved ? `Remove this ${noun} from your favorites` : `Save this ${noun} to your favorites`
      }
      className={className}
    >
      <BookmarkIcon size={iconSize} filled={saved} />
      {saved ? "Saved" : "Save"}
    </button>
  );
}
