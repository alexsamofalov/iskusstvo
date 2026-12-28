import Link from "next/link";

/** What a page is searched by (an artist, words), each with a link that takes it away. */
export function SearchChips({ chips }: { chips: { label: string; clear: string }[] }) {
  if (!chips.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Searching for">
      {chips.map((c) => (
        <li key={c.label}>
          <Link
            href={c.clear}
            scroll={false}
            aria-label={`${c.label}: remove`}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-3.5 text-[13px] font-medium text-surface"
          >
            {c.label}
            <span aria-hidden="true" className="opacity-70">
              ×
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
