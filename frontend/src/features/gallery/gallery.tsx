import Link from "next/link";
import { notFound } from "next/navigation";
import { Picture } from "@/components/picture";
import type { SalonPaintingFragment } from "@/gql/graphql";
import { byline, formatYears } from "@/lib/format";
import { getGallery, PAGE_SIZE } from "./gallery.data";
import { pageWindow } from "./pages";

interface Choice {
  mood?: string;
  style?: string;
  page: number;
}

/** This page's address with some of the choice changed; a new filter starts at page 1. */
function href(choice: Choice, change: Partial<Choice>) {
  const next = { ...choice, ...change };
  if ("mood" in change || "style" in change) next.page = 1;
  const params = new URLSearchParams();
  if (next.mood) params.set("mood", next.mood);
  if (next.style) params.set("style", next.style);
  if (next.page > 1) params.set("page", String(next.page));
  return params.size ? `/paintings?${params}` : "/paintings";
}

const number = new Intl.NumberFormat("en-GB");

function Caption({ painting }: { painting: SalonPaintingFragment }) {
  return (
    <>
      <span className="block font-display text-xl leading-tight font-semibold">{painting.name}</span>
      <span className="mt-0.5 block text-[13px] text-muted">
        {byline(painting.artists[0]?.name, formatYears(painting.year))}
      </span>
    </>
  );
}

/** The day's five, as the design's gallery cover: one large and four small. */
function Mosaic({ paintings }: { paintings: SalonPaintingFragment[] }) {
  if (paintings.length < 5) return null;
  return (
    <section
      aria-label="Today in the gallery"
      className="grid grid-cols-2 gap-2 md:h-[min(56vw,560px)] md:grid-cols-[2fr_1fr_1fr] md:grid-rows-2"
    >
      {paintings.slice(0, 5).map((p, i) => (
        <Link
          key={p.slug}
          href={`/paintings/${p.slug}`}
          className={`group relative overflow-hidden rounded ${i === 0 ? "col-span-2 aspect-[4/3] md:col-span-1 md:row-span-2 md:aspect-auto" : "aspect-square md:aspect-auto"}`}
        >
          <Picture image={p.image} alt={p.name} fit="cover" large={i === 0} className="h-full" />
          <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-4 pt-10 pb-3 text-white opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-visible:opacity-100">
            <span className="block truncate font-display text-lg font-semibold">{p.name}</span>
            <span className="block truncate text-xs opacity-85">{p.artists[0]?.name}</span>
          </span>
        </Link>
      ))}
    </section>
  );
}

function Chips({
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

function Pagination({ choice, last }: { choice: Choice; last: number }) {
  if (last <= 1) return null;
  const step = "inline-flex h-11 items-center rounded-full border border-line-strong px-4 text-sm font-medium";
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-center gap-2 border-t border-line pt-8">
      {choice.page > 1 && (
        <Link href={href(choice, { page: choice.page - 1 })} rel="prev" className={step}>
          ← Previous
        </Link>
      )}
      <ol className="flex flex-wrap items-center gap-1">
        {pageWindow(choice.page, last).map((p, i) =>
          p === null ? (
            <li key={`gap-${i}`} className="px-1 text-subtle" aria-hidden="true">
              …
            </li>
          ) : (
            <li key={p}>
              <Link
                href={href(choice, { page: p })}
                aria-current={p === choice.page ? "page" : undefined}
                className={`inline-flex size-11 items-center justify-center rounded-full text-sm tabular-nums ${p === choice.page ? "bg-ink font-semibold text-surface" : "text-muted"}`}
              >
                {p}
              </Link>
            </li>
          ),
        )}
      </ol>
      {choice.page < last && (
        <Link href={href(choice, { page: choice.page + 1 })} rel="next" className={step}>
          Next →
        </Link>
      )}
    </nav>
  );
}

/** Every painting there is to see, by mood and style, a page at a time. */
export async function Gallery(choice: Choice) {
  // The API skips at most 100,000 paintings: a page past that can't exist.
  if ((choice.page - 1) * PAGE_SIZE > 100_000) notFound();
  const gallery = await getGallery(choice.mood, choice.style, choice.page);
  const last = Math.max(1, Math.ceil(gallery.total / PAGE_SIZE));
  if (choice.page > last) notFound();
  const moodName = gallery.moods.find((m) => m.term.slug === choice.mood)?.term.name;
  const styleName = gallery.styles.find((s) => s.term.slug === choice.style)?.term.name;
  const filtered = Boolean(choice.mood || choice.style);
  return (
    <div className="flex flex-col gap-10">
      {!filtered && choice.page === 1 && <Mosaic paintings={gallery.featured} />}
      <header className="flex flex-col gap-6">
        <div>
          <p className="text-[13px] font-medium tracking-[0.12em] text-subtle uppercase">Gallery</p>
          <h1 className="mt-2 font-display text-[clamp(44px,5vw,64px)] leading-none font-medium">
            {filtered ? byline(moodName, styleName) || "The paintings" : "The paintings"}
          </h1>
          <p className="mt-3 text-[17px] text-muted">
            {number.format(gallery.total)} paintings
            {filtered ? "" : ", the best-known painters first"}
            {last > 1 && ` · page ${choice.page} of ${number.format(last)}`}
            {filtered && (
              <>
                {" · "}
                <Link href="/paintings" className="text-accent">
                  See them all
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <Chips label="Mood" terms={gallery.moods} current={choice.mood} link={(mood) => href(choice, { mood })} />
          <Chips label="Style" terms={gallery.styles} current={choice.style} link={(style) => href(choice, { style })} />
        </div>
      </header>
      {gallery.paintings.length ? (
        <ul className="columns-2 gap-x-6 md:columns-3 xl:columns-4">
          {gallery.paintings.map((p) => (
            <li key={p.slug} className="mb-8 break-inside-avoid">
              <Link href={`/paintings/${p.slug}`} className="group block">
                <Picture
                  image={p.image}
                  alt={p.name}
                  className="rounded-sm transition-shadow group-hover:shadow-frame"
                />
                <span className="mt-3 block">
                  <Caption painting={p} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-20 text-center font-display text-[28px] text-muted italic">
          No paintings in this mood and style.{" "}
          <Link href={href(choice, { style: undefined })} className="text-accent not-italic">
            Try any style
          </Link>
        </p>
      )}
      <Pagination choice={choice} last={last} />
    </div>
  );
}
