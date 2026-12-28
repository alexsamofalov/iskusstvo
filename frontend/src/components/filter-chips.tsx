import Link from "next/link";

const number = new Intl.NumberFormat("en-GB");

/**
 * A row of filter chips: each links to the page with it chosen (or, chosen already, cleared),
 * with how many works it holds.
 */
export function FilterChips({
  label,
  terms,
  current,
  link,
}: {
  label: string;
  terms: { works: number; term: { slug: string; name: string } }[];
  current: string | undefined;
  link: (slug: string | undefined) => string;
}) {
  return (
    <nav aria-label={label} className="flex items-baseline gap-3">
      <span className="w-14 flex-none text-[13px] text-subtle">{label}</span>
      <div className="-mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap">
        {terms.map(({ term, works }) => {
          const on = term.slug === current;
          return (
            <Link
              key={term.slug}
              href={link(on ? undefined : term.slug)}
              scroll={false}
              aria-current={on ? "true" : undefined}
              className={`inline-flex h-9 flex-none items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium ${on ? "bg-ink text-surface" : "bg-chip"}`}
            >
              {term.name}
              <span className="opacity-60">{number.format(works)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
