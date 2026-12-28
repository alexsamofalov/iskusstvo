import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { FilterChips } from "@/components/filter-chips";
import { centuryTerms, formatCentury, parseCentury } from "@/lib/filters";
import { byline } from "@/lib/format";
import { LENGTHS, lengthTerms, parseLength } from "@/lib/reading-length";
import { SearchBox } from "@/features/search/search-box";
import { SearchChips } from "@/features/search/search-chips";
import { shelfHref, type ShelfFilter, type ShelfPath } from "./links";
import { NovelWall } from "./novel-wall";
import { PoemWall } from "./poem-wall";
import { getShelf, SHELF_PAGE } from "./shelf.data";

const number = new Intl.NumberFormat("en-GB");

const SHELVES = {
  NOVEL: {
    path: "/books",
    title: "Books",
    blurb: "Novels to read here, in English, from every country and century, as long as you have.",
    noun: ["novel", "novels"],
  },
  POEM: {
    path: "/poems",
    title: "Poetry",
    blurb: "Poems to read aloud, by mood, country and century.",
    noun: ["poem", "poems"],
  },
} as const satisfies Record<string, { path: ShelfPath; title: string; blurb: string; noun: readonly [string, string] }>;

/**
 * Novels (`NOVEL`) or poems (`POEM`) to read: the choice by mood, country and century, and the
 * works, more as the reader scrolls. `page` opens it further on, as a link without JavaScript does.
 */
export async function Shelf({
  kind,
  filter,
  page,
  above,
}: {
  kind: keyof typeof SHELVES;
  filter: ShelfFilter;
  page: number;
  /** Above the works: a signed-in reader's open books. */
  above?: ReactNode;
}) {
  if ((page - 1) * SHELF_PAGE > 100_000) notFound();
  const { path, title, blurb, noun } = SHELVES[kind];
  const shelf = await getShelf(kind, filter, page);
  if (page > 1 && (page - 1) * SHELF_PAGE >= shelf.total) notFound();
  const link = (change: Partial<ShelfFilter>) => shelfHref(path, filter, change);
  const name = (terms: typeof shelf.moods, slug?: string) =>
    terms.find((t) => t.term.slug === slug)?.term.name;
  const searched = filter.q ? `“${filter.q}”` : undefined;
  const chosen = byline(
    shelf.artist?.name,
    searched,
    name(shelf.moods, filter.mood),
    name(shelf.countries, filter.country),
    filter.century === undefined ? undefined : formatCentury(filter.century),
    kind === "NOVEL" ? LENGTHS.find((l) => l.value === filter.length)?.name : undefined,
  );
  const next = page * SHELF_PAGE < shelf.total ? page + 1 : null;
  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-6">
        <div>
          <h1 className="font-display text-[clamp(48px,5vw,64px)] leading-none font-medium">
            {chosen || title}
          </h1>
          <p className="mt-3 text-[17px] text-muted">
            {chosen ? (
              <>
                {number.format(shelf.total)} {shelf.total === 1 ? noun[0] : noun[1]} ·{" "}
                <Link href={path} className="text-accent">
                  See them all
                </Link>
              </>
            ) : (
              <>
                {blurb} {number.format(shelf.total)} {noun[1]}.
              </>
            )}
            {page > 1 && (
              <>
                {" · from page "}
                {page}
                {" · "}
                <Link href={link({})} className="text-accent">
                  Back to the start
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <SearchBox
            kind={kind}
            params={Object.fromEntries(new URLSearchParams(link({}).split("?")[1] ?? ""))}
            query={filter.q}
            workPath={kind === "POEM" ? "/poems/" : undefined}
            noun={noun}
            placeholder={kind === "POEM" ? "Search poets and poems" : "Search writers and novels"}
          />
          <SearchChips
            chips={[
              ...(filter.artist
                ? [{ label: shelf.artist?.name ?? filter.artist, clear: link({ artist: undefined }) }]
                : []),
              ...(searched ? [{ label: searched, clear: link({ q: undefined }) }] : []),
            ]}
          />
          <FilterChips label="Mood" terms={shelf.moods} current={filter.mood} link={(mood) => link({ mood })} />
          <FilterChips
            label="Country"
            terms={shelf.countries}
            current={filter.country}
            link={(country) => link({ country })}
          />
          <FilterChips
            label="Century"
            terms={centuryTerms(shelf.centuries)}
            current={filter.century === undefined ? undefined : String(filter.century)}
            link={(c) => link({ century: parseCentury(c) })}
          />
          {kind === "NOVEL" && (
            <FilterChips
              label="Length"
              terms={lengthTerms(shelf.lengths, filter.length)}
              current={LENGTHS.find((l) => l.value === filter.length)?.slug}
              link={(slug) => link({ length: parseLength(slug) })}
            />
          )}
        </div>
      </header>
      {above}
      {shelf.total === 0 ? (
        <p className="py-20 text-center font-display text-[28px] text-muted italic">
          Nothing here for this choice.{" "}
          <Link href={path} className="text-accent not-italic">
            See them all
          </Link>
        </p>
      ) : kind === "NOVEL" ? (
        <NovelWall key={link({})} filter={filter} first={shelf.novels} next={next} />
      ) : (
        <PoemWall key={link({})} filter={filter} first={shelf.poems} next={next} />
      )}
    </div>
  );
}
