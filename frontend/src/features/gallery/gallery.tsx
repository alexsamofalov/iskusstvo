import Link from "next/link";
import { notFound } from "next/navigation";
import { FilterBar } from "@/components/filter-bar";
import { FilterMenu } from "@/components/filter-menu";
import { Picture } from "@/components/picture";
import type { SalonPaintingFragment } from "@/gql/graphql";
import { centuryTerms, formatCentury, menuOptions, parseCentury } from "@/lib/filters";
import { byline } from "@/lib/format";
import { getGallery, PAGE_SIZE } from "./gallery.data";
import { SearchBox } from "@/features/search/search-box";
import { GallerySlideshow } from "./gallery-slideshow";
import { GalleryWall } from "./gallery-wall";
import { filterOf, href, paramsOf, type Choice } from "./links";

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

/** Every painting there is to see, by mood and style; more load as the reader scrolls. */
export async function Gallery(choice: Choice) {
  // The API skips at most 100,000 paintings: a page past that can't exist.
  if ((choice.page - 1) * PAGE_SIZE > 100_000) notFound();
  const gallery = await getGallery(filterOf(choice), choice.page);
  const last = Math.max(1, Math.ceil(gallery.total / PAGE_SIZE));
  if (choice.page > last) notFound();
  const moodName = gallery.moods.find((m) => m.term.slug === choice.mood)?.term.name;
  const styleName = gallery.styles.find((s) => s.term.slug === choice.style)?.term.name;
  const countryName = gallery.countries.find((c) => c.term.slug === choice.country)?.term.name;
  const centuryName = choice.century === undefined ? undefined : formatCentury(choice.century);
  const artistName = gallery.artist?.name;
  const searched = choice.q ? `“${choice.q}”` : undefined;
  const filtered = Boolean(
    choice.mood || choice.style || choice.country || choice.century || choice.artist || choice.q,
  );
  return (
    <div className="flex flex-col gap-10">
      {!filtered && choice.page === 1 && <Mosaic paintings={gallery.featured} />}
      <header>
        <div>
          <p className="text-[13px] font-medium tracking-[0.12em] text-subtle uppercase">Gallery</p>
          <h1 className="mt-2 font-display text-[clamp(44px,5vw,64px)] leading-none font-medium">
            {filtered
              ? byline(artistName, searched, moodName, styleName, countryName, centuryName) || "The paintings"
              : "The paintings"}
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
          {gallery.paintings.length > 0 && (
            <GallerySlideshow
              choice={choice}
              first={gallery.paintings}
              next={choice.page < last ? choice.page + 1 : null}
              className="mt-5 inline-flex h-11 items-center gap-2 rounded-full border border-ink px-5 text-sm font-medium hover:bg-ink hover:text-surface"
            />
          )}
        </div>
      </header>
      <FilterBar
        sticky
        search={
          <SearchBox
            kind="PAINTING"
            params={paramsOf(choice)}
            query={choice.q}
            workPath="/paintings/"
            noun={["painting", "paintings"]}
            placeholder="Search painters and paintings"
          />
        }
        active={[
          ...(choice.artist ? [{ label: artistName ?? choice.artist, clear: href(choice, { artist: undefined }) }] : []),
          ...(searched ? [{ label: searched, clear: href(choice, { q: undefined }) }] : []),
          ...(moodName ? [{ label: moodName, clear: href(choice, { mood: undefined }) }] : []),
          ...(styleName ? [{ label: styleName, clear: href(choice, { style: undefined }) }] : []),
          ...(countryName ? [{ label: countryName, clear: href(choice, { country: undefined }) }] : []),
          ...(centuryName ? [{ label: centuryName, clear: href(choice, { century: undefined }) }] : []),
        ]}
        clearAll="/paintings"
      >
        <FilterMenu
          label="Mood"
          options={menuOptions(gallery.moods, choice.mood, (mood) => href(choice, { mood }))}
          clear={href(choice, { mood: undefined })}
        />
        <FilterMenu
          label="Style"
          options={menuOptions(gallery.styles, choice.style, (style) => href(choice, { style }))}
          clear={href(choice, { style: undefined })}
        />
        <FilterMenu
          label="Country"
          options={menuOptions(gallery.countries, choice.country, (country) => href(choice, { country }))}
          clear={href(choice, { country: undefined })}
        />
        <FilterMenu
          label="Century"
          options={menuOptions(
            centuryTerms(gallery.centuries),
            choice.century === undefined ? undefined : String(choice.century),
            (c) => href(choice, { century: parseCentury(c) }),
          )}
          clear={href(choice, { century: undefined })}
        />
      </FilterBar>
      {gallery.paintings.length ? (
        <GalleryWall
          key={href(choice, {})}
          choice={choice}
          first={gallery.paintings}
          next={choice.page < last ? choice.page + 1 : null}
        />
      ) : (
        <p className="py-20 text-center font-display text-[28px] text-muted italic">
          No paintings for this choice.{" "}
          <Link href="/paintings" className="text-accent not-italic">
            See them all
          </Link>
        </p>
      )}
    </div>
  );
}
