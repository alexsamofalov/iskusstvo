"use client";

import { usePathname, useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import type { WorkKind } from "@/gql/graphql";
import { MAX_SEARCH } from "@/lib/search";
import { suggestions } from "./search.actions";
import type { Suggestion } from "./search.data";

/** Waits this long after the last key before asking. */
const DEBOUNCE_MS = 150;

const lifespan = (s: Suggestion) =>
  s.birthYear || s.deathYear ? `${s.birthYear ?? "?"}–${s.deathYear ?? ""}` : undefined;

/**
 * A search for one page of works (`kind`), suggesting artists first, then works, as one types.
 * Choosing an artist shows their works here (as `artistParam`); a work opens at `workPath` +
 * its slug, or, with none (music and novels have no page each), is searched for here by name.
 * Enter searches for the words typed. The page's other choices (`params`) are kept.
 * Without JavaScript it's a plain form that searches the words.
 */
export function SearchBox({
  kind,
  params,
  query,
  artistParam = "artist",
  workPath,
  noun,
  placeholder,
}: {
  kind: WorkKind;
  /** The page's other choices, kept by a search (not its page number). */
  params: Record<string, string>;
  /** The words searched now. */
  query?: string;
  artistParam?: string;
  workPath?: string;
  /** What the page shows: ["novel", "novels"], for an artist's count. */
  noun: readonly [string, string];
  placeholder: string;
}) {
  const router = useRouter();
  const path = usePathname();
  const id = useId();
  const [text, setText] = useState(query ?? "");
  const [found, setFound] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const asked = useRef(0);

  const go = (change: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(change))
      if (value) next.set(key, value);
      else next.delete(key);
    setOpen(false);
    router.push(next.size ? `${path}?${next}` : path, { scroll: false });
  };

  const choose = (s: Suggestion) => {
    if (s.type === "ARTIST") {
      setText("");
      go({ [artistParam]: s.slug, q: undefined });
    } else if (workPath) {
      setOpen(false);
      router.push(`${workPath}${s.slug}`);
    } else {
      setText(s.name);
      go({ q: s.name });
    }
  };

  const type = (value: string) => {
    setText(value);
    setActive(-1);
    clearTimeout(wait.current);
    if (!value.trim()) {
      asked.current++;
      setFound([]);
      setOpen(false);
      return;
    }
    wait.current = setTimeout(async () => {
      const n = ++asked.current;
      const got = await suggestions(kind, value).catch(() => []);
      // An answer to an older text is too late.
      if (n !== asked.current) return;
      setFound(got);
      setOpen(got.length > 0);
    }, DEBOUNCE_MS);
  };

  const shown = open && found.length > 0;
  const option = (i: number) => `${id}-option-${i}`;
  const artists = found.filter((s) => s.type === "ARTIST").length;

  return (
    <form
      role="search"
      action={path}
      method="get"
      className="relative w-full max-w-[520px]"
      onSubmit={(e) => {
        e.preventDefault();
        const chosen = shown && active >= 0 ? found[active] : undefined;
        if (chosen) choose(chosen);
        else go({ q: text.trim() || undefined });
      }}
    >
      {Object.entries(params).map(([key, value]) =>
        key === "q" || key === "page" ? null : <input key={key} type="hidden" name={key} value={value} />,
      )}
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-subtle"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        name="q"
        value={text}
        maxLength={MAX_SEARCH}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-label={placeholder}
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? option(active) : undefined}
        onChange={(e) => type(e.target.value)}
        onFocus={() => found.length > 0 && setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && found.length) {
            e.preventDefault();
            setOpen(true);
            setActive((i) => (i + 1) % found.length);
          } else if (e.key === "ArrowUp" && found.length) {
            e.preventDefault();
            setOpen(true);
            setActive((i) => (i <= 0 ? found.length - 1 : i - 1));
          } else if (e.key === "Escape" && shown) {
            e.preventDefault();
            setOpen(false);
          }
        }}
        className="h-12 w-full rounded-full border border-line-strong bg-surface pr-4 pl-11 text-[15px] text-ink placeholder:text-subtle focus:border-ink focus:outline-none [&::-webkit-search-cancel-button]:cursor-pointer"
      />
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-label="Suggestions"
        hidden={!shown}
        className="absolute inset-x-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-2xl border border-line bg-surface py-2 shadow-frame"
      >
        {found.map((s, i) => (
          <li
            key={`${s.type}:${s.slug}`}
            id={option(i)}
            role="option"
            aria-selected={i === active}
            // Before the input's blur closes the list.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(s)}
            onMouseEnter={() => setActive(i)}
            className={`cursor-pointer px-4 py-2 ${i === active ? "bg-chip" : ""} ${i === artists && i > 0 ? "mt-1 border-t border-line pt-3" : ""}`}
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[15px] text-ink">{s.name}</span>
              <span className="flex-none text-[11px] font-medium tracking-[0.08em] text-subtle uppercase">
                {s.type === "ARTIST" ? "Artist" : noun[0]}
              </span>
            </span>
            <span className="block truncate text-[13px] text-muted">
              {s.type === "ARTIST"
                ? [lifespan(s), s.works ? `${s.works} ${s.works === 1 ? noun[0] : noun[1]}` : undefined]
                    .filter(Boolean)
                    .join(" · ")
                : [s.artistName, s.year].filter(Boolean).join(" · ")}
            </span>
          </li>
        ))}
      </ul>
    </form>
  );
}
