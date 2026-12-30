"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAskForAccount } from "@/components/accounts";
import { HeartIcon } from "@/components/icons";
import type { CollectionType, Visibility } from "@/gql/graphql";
import { useCollectionsDialog } from "./collections-dialog";
import {
  deleteCollection,
  likeCollection,
  moveInCollection,
  setInCollection,
  type Ref,
} from "./collections.actions";

const PILL =
  "inline-flex h-11 items-center gap-2 rounded-full border border-line-strong bg-surface px-[18px] text-sm font-medium hover:border-ink disabled:opacity-50";

/** The heart on someone's gallery or playlist, with its count. */
export function CollectionLike({
  id,
  type,
  likes,
  liked,
  signedIn,
}: {
  id: string;
  type: CollectionType;
  likes: number;
  liked: boolean;
  signedIn: boolean;
}) {
  const [state, setState] = useState({ likes, liked });
  const ask = useAskForAccount();
  const kind = type === "PLAYLIST" ? "playlist" : "gallery";
  async function toggle() {
    if (!signedIn) return ask(`Like this ${kind}?`);
    const before = state;
    const on = !state.liked;
    setState({ liked: on, likes: Math.max(0, state.likes + (on ? 1 : -1)) });
    const answer = await likeCollection(id, on);
    if (answer.ok) setState(answer.value);
    else {
      setState(before);
      if (answer.signedOut) ask(`Sign in again to like this ${kind}?`);
    }
  }
  return (
    <button
      type="button"
      onClick={() => void toggle()}
      aria-pressed={state.liked}
      aria-label={state.liked ? `Unlike this ${kind}` : `Like this ${kind}`}
      className={`${PILL} aria-pressed:text-accent`}
    >
      <HeartIcon size={18} filled={state.liked} />
      <span className="tabular-nums">{state.likes > 0 ? state.likes : "Like"}</span>
    </button>
  );
}

/** Edit and Delete, for the owner. */
export function OwnerActions({
  id,
  type,
  name,
  description,
  visibility,
}: {
  id: string;
  type: CollectionType;
  name: string;
  description: string | null;
  visibility: Visibility;
}) {
  const open = useCollectionsDialog();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const kind = type === "PLAYLIST" ? "playlist" : "gallery";
  return (
    <>
      <button
        type="button"
        className={PILL}
        onClick={() =>
          open({
            mode: "edit",
            type,
            id,
            fields: { name, description: description ?? "", visibility },
          })
        }
      >
        Edit
      </button>
      <button
        type="button"
        disabled={busy}
        className={`${PILL} text-danger`}
        onClick={async () => {
          if (!window.confirm(`Delete “${name}”? The ${kind} goes; its works stay on pagesiq.`)) return;
          setBusy(true);
          const answer = await deleteCollection(id);
          if (answer.ok) router.push(`/you?tab=${kind === "playlist" ? "playlists" : "galleries"}`);
          else {
            setBusy(false);
            window.alert(answer.error);
          }
        }}
      >
        Delete
      </button>
    </>
  );
}

const TOOL =
  "inline-flex min-h-9 items-center rounded-full px-2.5 text-[13px] font-medium text-muted hover:bg-chip hover:text-ink disabled:opacity-30";

/** Under each work, for the owner: move it earlier or later, or take it out. */
export function ItemTools({
  id,
  work,
  position,
  last,
  title,
  compact = false,
}: {
  id: string;
  work: Ref;
  position: number;
  last: boolean;
  title: string;
  /** Arrows and a cross, for a row. */
  compact?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function act(call: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    const answer = await call();
    setBusy(false);
    if (answer.ok) router.refresh();
    else window.alert(answer.error);
  }
  return (
    <div
      className={`flex items-center gap-1 ${compact ? "flex-none" : "flex-wrap"}`}
      aria-busy={busy}
    >
      <button
        type="button"
        disabled={busy || position === 0}
        aria-label={`Move ${title} earlier`}
        className={TOOL}
        onClick={() => void act(() => moveInCollection(id, work, position - 1))}
      >
        {compact ? "↑" : "← Earlier"}
      </button>
      <button
        type="button"
        disabled={busy || last}
        aria-label={`Move ${title} later`}
        className={TOOL}
        onClick={() => void act(() => moveInCollection(id, work, position + 1))}
      >
        {compact ? "↓" : "Later →"}
      </button>
      <button
        type="button"
        disabled={busy}
        aria-label={`Remove ${title}`}
        className={`${TOOL} ${compact ? "" : "ml-auto"}`}
        onClick={() => void act(() => setInCollection(id, [work], false))}
      >
        {compact ? "✕" : "Remove"}
      </button>
    </div>
  );
}
