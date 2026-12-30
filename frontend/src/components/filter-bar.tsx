import Link from "next/link";
import type { ReactNode } from "react";

/** A choice in force, with the page without it. */
export interface ActiveFilter {
  label: string;
  clear: string;
}

/**
 * A page's filters in one bar: a search, then a button for each filter (`FilterMenu`), and
 * under them the choices in force, each with a × that takes it away, and Clear all. `sticky`
 * keeps it at the top of the screen as the works scroll under it, from a tablet's width (on a
 * phone it would take a fifth of the screen). Its background is plain: a backdrop blur would
 * make it the box the menus' `fixed` sheet is placed in, not the screen.
 */
export function FilterBar({
  search,
  children,
  active,
  clearAll,
  sticky = false,
}: {
  search?: ReactNode;
  children: ReactNode;
  active: ActiveFilter[];
  /** The page with no choice. */
  clearAll: string;
  sticky?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-3 ${sticky ? "relative z-30 -mx-5 bg-page px-5 py-3 sm:sticky sm:top-0 sm:-mx-8 sm:px-8" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {search && <div className="w-full sm:mr-2 sm:w-auto sm:flex-[1_1_300px] sm:max-w-[440px]">{search}</div>}
        <div role="group" aria-label="Filters" className="flex flex-wrap items-center gap-2">
          {children}
        </div>
      </div>
      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <ul className="contents" aria-label="Chosen">
            {active.map((c) => (
              <li key={c.label}>
                <Link
                  href={c.clear}
                  scroll={false}
                  aria-label={`${c.label}: remove`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-chip pr-2.5 pl-3 text-[13px] font-medium text-ink hover:bg-well"
                >
                  {c.label}
                  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="opacity-60">
                    <path d="m2 2 6 6M8 2 2 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </Link>
              </li>
            ))}
          </ul>
          {active.length > 1 && (
            <Link href={clearAll} scroll={false} className="ml-1 text-[13px] font-medium text-accent">
              Clear all
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
