"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut } from "./actions";
import { Avatar } from "./avatar";

/** The avatar in the nav, and its menu: the account page and signing out. */
export function AccountMenu({
  name,
  email,
  avatar,
}: {
  name: string;
  email: string;
  avatar: string | null;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account: ${name}`}
        className="flex size-11 items-center justify-center rounded-full"
      >
        <Avatar name={name} src={avatar} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-xl border border-line bg-surface shadow-pop"
        >
          <div className="border-b border-line px-4 py-3">
            <p className="truncate font-medium">{name}</p>
            <p className="truncate text-[13px] text-muted">{email}</p>
          </div>
          {(
            [
              ["/you", "Favorites"],
              ["/you?tab=liked", "Liked"],
              ["/you?tab=galleries", "Galleries"],
              ["/you?tab=playlists", "Playlists"],
              ["/you?tab=reading", "Reading"],
            ] as const
          ).map(([href, label]) => (
            <Link
              key={href}
              role="menuitem"
              href={href}
              onClick={() => setOpen(false)}
              className="block px-4 py-2.5 text-[15px] hover:bg-chip"
            >
              {label}
            </Link>
          ))}
          <div className="border-t border-line" />
          <Link
            role="menuitem"
            href="/account"
            onClick={() => setOpen(false)}
            className="block px-4 py-3 text-[15px] hover:bg-chip"
          >
            Account
          </Link>
          <form action={signOut}>
            <button
              role="menuitem"
              type="submit"
              className="block w-full px-4 py-3 text-left text-[15px] hover:bg-chip"
            >
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
