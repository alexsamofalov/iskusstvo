"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { MenuOption } from "@/lib/filters";

const number = new Intl.NumberFormat("en-GB");

/** A menu longer than this gets a box to narrow it. */
const NARROW_FROM = 10;

/** The panel's width, and how near the screen's edge it may come. */
const PANEL = 300;
const EDGE = 16;

/**
 * A filter as a button that opens its choices: idle it shows the filter's name, chosen it is
 * filled and shows the choice. A `<details>`, so it opens without JavaScript too; with it, a
 * click outside or Escape closes it, and long lists can be narrowed by typing. On a phone the
 * choices rise as a sheet from the bottom.
 */
export function FilterMenu({
  label,
  options,
  clear,
}: {
  label: string;
  options: MenuOption[];
  /** The page without this filter, when one is chosen. */
  clear?: string;
}) {
  const [open, setOpen] = useState(false);
  const [right, setRight] = useState(false);
  const [narrow, setNarrow] = useState("");
  const box = useRef<HTMLDetailsElement>(null);
  const chosen = options.find((o) => o.on);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      box.current?.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const shown = narrow
    ? options.filter((o) => o.name.toLowerCase().includes(narrow.trim().toLowerCase()))
    : options;
  const close = () => setOpen(false);

  return (
    <details
      ref={box}
      open={open}
      onToggle={(e) => {
        const now = e.currentTarget.open;
        if (now) {
          const at = e.currentTarget.getBoundingClientRect();
          setRight(at.left + PANEL > window.innerWidth - EDGE);
        } else setNarrow("");
        setOpen(now);
      }}
      className="relative"
    >
      <summary
        aria-label={chosen ? `${label}: ${chosen.name}` : label}
        className={`flex h-11 cursor-pointer list-none items-center gap-2 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors select-none [&::-webkit-details-marker]:hidden ${
          chosen
            ? "border-ink bg-ink text-surface"
            : `bg-surface text-ink hover:border-ink ${open ? "border-ink" : "border-line-strong"}`
        }`}
      >
        {chosen ? (
          <>
            <span className="opacity-70">{label}</span>
            <span className="max-w-[160px] truncate">{chosen.name}</span>
          </>
        ) : (
          label
        )}
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          aria-hidden="true"
          className={`transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </summary>
      {open && <div aria-hidden="true" className="fixed inset-0 z-40 bg-black/30 sm:hidden" onClick={close} />}
      <div
        className={`z-50 flex flex-col rounded-2xl border border-line bg-surface p-2 shadow-frame max-sm:fixed max-sm:inset-x-3 max-sm:bottom-3 max-sm:max-h-[70vh] sm:absolute sm:top-[calc(100%+8px)] sm:w-[300px] ${right ? "sm:right-0" : "sm:left-0"}`}
      >
        <p className="px-3 pt-2 pb-1 text-[11px] font-medium tracking-[0.1em] text-subtle uppercase">{label}</p>
        {options.length > NARROW_FROM && (
          <input
            type="search"
            value={narrow}
            onChange={(e) => setNarrow(e.target.value)}
            placeholder={`Find a ${label.toLowerCase()}`}
            aria-label={`Find a ${label.toLowerCase()}`}
            className="mx-1 my-1 h-9 rounded-lg border border-line bg-page px-3 text-sm focus:border-ink focus:outline-none"
          />
        )}
        <ul className="min-h-0 overflow-y-auto overscroll-contain sm:max-h-[min(340px,55vh)]">
          {shown.map((o) => (
            <li key={o.slug}>
              <Link
                href={o.href}
                scroll={false}
                onClick={close}
                aria-current={o.on ? "true" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-chip ${o.on ? "font-semibold" : ""}`}
              >
                <span className="flex size-4 flex-none items-center justify-center" aria-hidden="true">
                  {o.on && (
                    <svg width="14" height="14" viewBox="0 0 14 14">
                      <path d="m3 7.5 2.5 2.5L11 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate">{o.name}</span>
                {o.works !== undefined && (
                  <span className="flex-none text-xs text-subtle tabular-nums">{number.format(o.works)}</span>
                )}
              </Link>
            </li>
          ))}
          {!shown.length && <li className="px-3 py-2 text-sm text-muted">None by that name.</li>}
        </ul>
        {chosen && clear && (
          <Link
            href={clear}
            scroll={false}
            onClick={close}
            className="mt-1 border-t border-line px-3 pt-2.5 pb-1.5 text-sm font-medium text-accent"
          >
            Any {label.toLowerCase()}
          </Link>
        )}
      </div>
    </details>
  );
}
