import Link from "next/link";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { ArtistByline, ArtistLink } from "@/components/artist-link";
import { notFound } from "next/navigation";
import { FullscreenButton } from "@/components/fullscreen-button";
import { PlusIcon } from "@/components/icons";
import { Picture } from "@/components/picture";
import { ShareButton } from "@/components/share-button";
import { LikeButton, SaveButton } from "@/components/work-state";
import { SaveToCollectionButton } from "@/features/collections/collections-dialog";
import { byline, formatYears, lifeYears } from "@/lib/format";
import { getPainting, getRelated, RELATED_PAGE } from "./artwork.data";
import { PairsWellWith } from "./pairs-well-with";
import { PaintingSlideshow } from "./painting-slideshow";
import { RelatedWall } from "./related-wall";

/** Controls on the picture's corner: faint until pointed at. */
const ON_PICTURE =
  "flex size-10 items-center justify-center rounded-full bg-black/35 text-white opacity-60 backdrop-blur transition-opacity hover:opacity-100 focus-visible:opacity-100";

/** Quiet controls under the picture: text until hovered, never a block of colour. */
const QUIET =
  "inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm text-muted hover:bg-chip hover:text-ink aria-pressed:text-accent";

function size(d: { heightCm?: number | null; widthCm?: number | null } | null | undefined) {
  if (!d?.heightCm || !d.widthCm) return undefined;
  const cm = (n: number) => (Math.round(n * 10) / 10).toString();
  return `${cm(d.heightCm)} × ${cm(d.widthCm)} cm`;
}

/**
 * A painting's page. The picture comes first, as large as the screen allows; under it, its name
 * and quiet controls. What there is to know about it waits below, then paintings like it.
 */
export async function Artwork({ slug }: { slug: string }) {
  const painting = await getPainting(slug);
  if (!painting) notFound();
  const artist = painting.artists[0];
  const mood = painting.moods[0];
  const path = `/paintings/${painting.slug}`;
  const work = { kind: "PAINTING", id: painting.id } as const;
  const ratio = painting.image?.ratio ?? 0.8;
  const facts: [string, ReactNode][] = [
    [
      "Artist",
      artist && (
        <>
          <ArtistLink artist={artist} className="text-accent" />
          {lifeYears(artist.birthYear, artist.deathYear) &&
            `, ${lifeYears(artist.birthYear, artist.deathYear)}`}
        </>
      ),
    ],
    ["Date", formatYears(painting.year)],
    ["Movement", painting.styles.map((s) => s.name).join(", ") || undefined],
    ["Medium", painting.medium ?? undefined],
    ["Size", size(painting.dimensions)],
    ["Museum", painting.museum?.name],
    ["Inventory", painting.inventoryNumber ?? undefined],
  ];
  return (
    <>
      <section aria-label="Painting" className="flex flex-col items-center px-3 pt-4 sm:px-6 sm:pt-6">
        <div
          id="painting"
          className="relative w-[min(100%,calc((100svh-11.5rem)*var(--ratio)))]"
          style={{ "--ratio": ratio } as CSSProperties}
        >
          <Picture image={painting.image} alt={painting.name} large priority label="Painting" />
          <div className="absolute right-2 bottom-2 flex gap-2">
            <PaintingSlideshow painting={painting} title="Slideshow: this painting and paintings like it" className={ON_PICTURE}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8 5.5v13l10.5-6.5z" />
              </svg>
            </PaintingSlideshow>
            <FullscreenButton selector="#painting img" label="See it on the whole screen" className={ON_PICTURE} />
          </div>
        </div>
      </section>
      <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 pt-4 sm:px-8">
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(22px,2.2vw,28px)] leading-tight font-medium">
            {painting.name}
          </h1>
          <p className="text-sm text-muted">
            <ArtistByline artist={artist} rest={[formatYears(painting.year)]} />
          </p>
        </div>
        <div className="-mx-3 flex flex-wrap items-center">
          <LikeButton work={work} noun="painting" iconSize={17} className={QUIET} />
          <SaveToCollectionButton works={[work]} noun="painting" className={QUIET}>
            <PlusIcon size={17} />
            <span className="sm:hidden">Gallery</span>
            <span className="hidden sm:inline">Save to gallery</span>
          </SaveToCollectionButton>
          <SaveButton work={work} noun="painting" iconSize={17} className={QUIET} />
          <ShareButton title={painting.name} path={path} className={QUIET} />
          <PaintingSlideshow painting={painting} className={QUIET} />
          <a href="#about" className={`${QUIET} max-sm:hidden`}>
            About it ↓
          </a>
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-20 px-5 pt-20 sm:px-8">
        <section id="about" aria-label="About the painting" className="grid scroll-mt-6 gap-x-16 gap-y-10 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-6">
            <nav aria-label="Breadcrumb" className="text-[13px] text-subtle">
              <Link href="/paintings" className="hover:text-ink">
                Gallery
              </Link>
              {mood && (
                <>
                  {" / "}
                  <Link href={`/paintings?mood=${mood.slug}`} className="hover:text-ink">
                    {mood.name}
                  </Link>
                </>
              )}
            </nav>
            {painting.description ? (
              <Description text={painting.description} />
            ) : (
              <p className="text-muted">{byline(painting.name, artist?.name, formatYears(painting.year))}</p>
            )}
            {(painting.moods.length > 0 || painting.styles.length > 0) && (
              <ul className="flex flex-wrap gap-2" aria-label="Moods and styles">
                {painting.moods.map((m) => (
                  <li key={m.slug}>
                    <Link href={`/paintings?mood=${m.slug}`} className="inline-flex rounded-full bg-chip px-3 py-1.5 text-[13px] font-medium">
                      {m.name}
                    </Link>
                  </li>
                ))}
                {painting.styles.map((s) => (
                  <li key={s.slug}>
                    <Link href={`/paintings?style=${s.slug}`} className="inline-flex rounded-full bg-chip px-3 py-1.5 text-[13px] font-medium">
                      {s.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-col gap-8">
            <dl className="grid grid-cols-[100px_1fr] gap-x-4 gap-y-2 text-[14px]">
              {facts
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-subtle">{label}</dt>
                    <dd className="text-ink-soft">{value}</dd>
                  </div>
                ))}
            </dl>
            <PairsWellWith painting={painting.slug} />
          </div>
        </section>
        <Suspense fallback={null}>
          <Related id={painting.id} />
        </Suspense>
      </div>
    </>
  );
}

/** Paintings like this one, more as the reader scrolls; nothing when there are none. */
async function Related({ id }: { id: string }) {
  const first = await getRelated(id, 0).catch(() => []);
  if (!first.length) return null;
  return (
    <section aria-labelledby="related" className="flex flex-col gap-8">
      <h2 id="related" className="border-t border-ink pt-4 font-display text-[clamp(28px,3vw,36px)] font-medium">
        More like this
      </h2>
      <RelatedWall id={id} first={first} next={first.length === RELATED_PAGE ? RELATED_PAGE : null} />
    </section>
  );
}

/** The first paragraph, and the rest behind "Read more". */
function Description({ text }: { text: string }) {
  const [first, ...rest] = text.split(/\n\s*\n/);
  return (
    <div className="flex flex-col gap-3 text-base leading-[1.7] text-ink-soft">
      <p>{first}</p>
      {rest.length > 0 && (
        <details className="group flex flex-col gap-3">
          <summary className="cursor-pointer list-none text-sm font-medium text-accent group-open:hidden">
            Read more
          </summary>
          {rest.map((p, i) => (
            <p key={i} className="mt-3">
              {p}
            </p>
          ))}
        </details>
      )}
    </div>
  );
}

export async function paintingTitle(slug: string) {
  const painting = await getPainting(slug);
  return painting && byline(painting.name, painting.artists[0]?.name);
}
