import { Fragment, type ReactNode } from "react";
import { masonry } from "@/lib/masonry";

/** Two columns on a phone, three from `md`, four from `xl`: one is shown, by CSS alone. */
const LAYOUTS = [
  { columns: 2, className: "flex md:hidden" },
  { columns: 3, className: "hidden md:flex xl:hidden" },
  { columns: 4, className: "hidden xl:flex" },
] as const;

/**
 * Items in even columns that grow at the bottom as more come, nothing shown ever moving. Each
 * screen width's layout is in the page and CSS shows one, so the server's markup is the one the
 * reader keeps (no reshuffle when the page wakes up); a lazy image that's hidden isn't fetched.
 */
export function Masonry<T>({
  items,
  height,
  itemKey,
  render,
  label,
}: {
  items: T[];
  /** An item's height in a column one unit wide (a picture: 1 / its ratio, plus its caption). */
  height: (item: T) => number;
  itemKey: (item: T) => string;
  render: (item: T) => ReactNode;
  label?: string;
}) {
  return (
    <>
      {LAYOUTS.map(({ columns, className }) => (
        <div key={columns} className={`${className} items-start gap-x-6`} aria-label={label}>
          {masonry(items, columns, height).map((column, c) => (
            <ul key={c} className="flex min-w-0 flex-1 flex-col gap-8">
              {column.map((item) => (
                <Fragment key={itemKey(item)}>{render(item)}</Fragment>
              ))}
            </ul>
          ))}
        </div>
      ))}
    </>
  );
}
