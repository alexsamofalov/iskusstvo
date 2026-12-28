import Link from "next/link";
import { notFound } from "next/navigation";
import { Picture } from "@/components/picture";
import type { SalonPaintingFragment } from "@/gql/graphql";
import { byline } from "@/lib/format";
import { getGallery, PAGE_SIZE } from "./gallery.data";
import { GalleryWall } from "./gallery-wall";
import { href, type Choice } from "./links";

const number = new Intl.NumberFormat("en-GB");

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

/** Every painting there is to see, by mood and style; more load as the reader scrolls. */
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
            {choice.page > 1 && (
              <>
                {" · from page "}
                {choice.page}
                {" · "}
                <Link href={href(choice, { page: 1 })} className="text-accent">
                  Back to the start
                </Link>
              </>
            )}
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
        <GalleryWall
          key={href(choice, {})}
          choice={choice}
          first={gallery.paintings}
          next={choice.page < last ? choice.page + 1 : null}
        />
      ) : (
        <p className="py-20 text-center font-display text-[28px] text-muted italic">
          No paintings in this mood and style.{" "}
          <Link href={href(choice, { style: undefined })} className="text-accent not-italic">
            Try any style
          </Link>
        </p>
      )}
    </div>
  );
}
