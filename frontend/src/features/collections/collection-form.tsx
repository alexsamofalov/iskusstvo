"use client";

import { useEffect, useState } from "react";
import { CheckIcon } from "@/components/icons";
import type { CollectionType, Visibility } from "@/gql/graphql";
import {
  likedToStartWith,
  type CollectionFields,
  type Ref,
  type StartWork,
} from "./collections.actions";

const NAME_MAX = 80;
const DESCRIPTION_MAX = 1000;

const INPUT =
  "w-full rounded-lg border border-line-strong bg-surface px-4 py-3 text-[15px] outline-none focus:border-ink";

/** Code points, as the API counts them: an emoji is one. */
const chars = (s: string) => [...s].length;

/**
 * The design's "New gallery" form: a name, a description, who can see it and, when making one,
 * works you liked to start with. `editing` fills it from a collection to change.
 */
export function CollectionForm({
  type,
  editing,
  including,
  busy,
  error,
  onCancel,
  onSubmit,
}: {
  type: CollectionType;
  editing?: CollectionFields;
  /** What the new one will hold anyway ("this painting"), shown above the liked works. */
  including?: string;
  busy: boolean;
  error?: string;
  onCancel: () => void;
  onSubmit: (fields: CollectionFields, start: Ref[]) => void;
}) {
  const noun = type === "PLAYLIST" ? "playlist" : "gallery";
  const [name, setName] = useState(editing?.name ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [visibility, setVisibility] = useState<Visibility>(editing?.visibility ?? "PRIVATE");
  const [liked, setLiked] = useState<StartWork[] | null>(editing ? [] : null);
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    if (editing) return;
    let live = true;
    likedToStartWith(type).then(
      (works) => live && setLiked(works),
      () => live && setLiked([]),
    );
    return () => {
      live = false;
    };
  }, [editing, type]);

  const key = (w: Ref) => `${w.kind}:${w.id}`;
  const toggle = (w: Ref) =>
    setPicked((p) => (p.includes(key(w)) ? p.filter((k) => k !== key(w)) : [...p, key(w)]));
  const tooLong = chars(name.trim()) > NAME_MAX || chars(description.trim()) > DESCRIPTION_MAX;

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || tooLong || busy) return;
        const start = (liked ?? []).filter((w) => picked.includes(key(w)));
        onSubmit({ name, description, visibility }, start);
      }}
    >
      <div className="flex flex-col gap-6 overflow-y-auto px-8 py-6">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">Name</span>
          <input
            className={INPUT}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={NAME_MAX * 2}
            required
            autoFocus
            placeholder={type === "PLAYLIST" ? "Music for a rainy morning" : "Letters at Dusk"}
          />
          {chars(name.trim()) > NAME_MAX && (
            <span className="text-[13px] text-danger">At most {NAME_MAX} characters.</span>
          )}
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">
            Description <span className="font-normal text-muted">· optional</span>
          </span>
          <textarea
            className={`${INPUT} min-h-24 resize-y`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What ties these works together?"
          />
          {chars(description.trim()) > DESCRIPTION_MAX && (
            <span className="text-[13px] text-danger">At most {DESCRIPTION_MAX} characters.</span>
          )}
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Who can see it</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["PUBLIC", "Public", `Anyone with the link can see it and like it.`],
                ["PRIVATE", "Private", `Only you.`],
              ] as const
            ).map(([value, label, about]) => (
              <label
                key={value}
                className="flex cursor-pointer gap-3 rounded-lg border border-line-strong p-4 has-checked:border-ink has-checked:bg-chip"
              >
                <input
                  type="radio"
                  name="visibility"
                  value={value}
                  checked={visibility === value}
                  onChange={() => setVisibility(value)}
                  className="mt-1 accent-ink"
                />
                <span>
                  <span className="block font-semibold">{label}</span>
                  <span className="block text-[13px] leading-snug text-muted">{about}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {!editing && (
          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium">
              Start with works you liked
              {picked.length > 0 && <span className="font-normal text-muted"> · {picked.length} selected</span>}
            </p>
            {including && <p className="-mt-1 text-[13px] text-muted">{including}</p>}
            {liked === null ? (
              <div className="h-24 rounded bg-well" aria-busy="true" />
            ) : liked.length === 0 ? (
              <p className="text-[13px] text-muted">
                Works you like will show here, to start a {noun} with.
              </p>
            ) : (
              <ul className="grid grid-cols-4 gap-3">
                {liked.map((w) => {
                  const on = picked.includes(key(w));
                  return (
                    <li key={key(w)}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(w)}
                        className="flex w-full flex-col gap-1.5 text-left"
                      >
                        <span
                          className={`relative block aspect-square w-full overflow-hidden rounded bg-chip ${on ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""}`}
                          style={{ backgroundColor: w.image?.dominantColor ?? undefined }}
                        >
                          {w.image?.urls.desktopThumb ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={w.image.urls.desktopThumb}
                              alt=""
                              className="absolute inset-0 h-full w-full object-cover"
                            />
                          ) : (
                            <span className="absolute inset-2 overflow-hidden font-display text-[15px] leading-tight">
                              {w.title}
                            </span>
                          )}
                          {on && (
                            <span className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-ink text-surface">
                              <CheckIcon size={14} />
                            </span>
                          )}
                        </span>
                        <span className="truncate text-xs">{w.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-3 border-t border-line px-8 py-5">
        <button
          type="button"
          onClick={onCancel}
          className="h-11 rounded-full border border-line-strong px-5 text-sm font-medium"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!name.trim() || tooLong || busy}
          className="h-11 rounded-full bg-ink px-5 text-sm font-semibold text-surface disabled:opacity-50"
        >
          {editing ? "Save changes" : `Create ${noun}`}
        </button>
      </div>
    </form>
  );
}
