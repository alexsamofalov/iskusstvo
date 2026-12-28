import Link from "next/link";
import type { ReactNode } from "react";
import { ArtistByline, ArtistLink } from "@/components/artist-link";
import { notFound } from "next/navigation";
import { BookmarkIcon } from "@/components/icons";
import { Picture } from "@/components/picture";
import { ShareButton } from "@/components/share-button";
import { LikeButton, SaveButton } from "@/components/work-state";
import { SaveToCollectionButton } from "@/features/collections/collections-dialog";
import { byline, formatYears, lifeYears } from "@/lib/format";
import { getPainting } from "./artwork.data";
import { PairsWellWith } from "./pairs-well-with";

const PILL =
  "inline-flex h-11 items-center gap-2 rounded-full border border-line-strong bg-surface px-[18px] text-sm font-medium";

function size(d: { heightCm?: number | null; widthCm?: number | null } | null | undefined) {
  if (!d?.heightCm || !d.widthCm) return undefined;
  const cm = (n: number) => (Math.round(n * 10) / 10).toString();
  return `${cm(d.heightCm)} × ${cm(d.widthCm)} cm`;
}

export async function Artwork({ slug }: { slug: string }) {
  const painting = await getPainting(slug);
  if (!painting) notFound();
  const artist = painting.artists[0];
  const mood = painting.moods[0];
  const path = `/paintings/${painting.slug}`;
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
    ["Movement", painting.styles.map((s) => s.name).join(", ") || undefined],
    ["Medium", painting.medium ?? undefined],
    ["Size", size(painting.dimensions)],
    ["Museum", painting.museum?.name],
    ["Inventory", painting.inventoryNumber ?? undefined],
  ];
  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-muted">
        <Link href="/paintings" className="text-accent">
          Gallery
        </Link>
        {mood && (
          <>
            {" / "}
            <Link href={`/paintings?mood=${mood.slug}`} className="text-accent">
              {mood.name}
            </Link>
          </>
        )}
        {" / "}
        <span aria-current="page">{painting.name}</span>
      </nav>
      <div className="flex flex-wrap items-start gap-12">
        <div className="flex min-w-0 flex-[2_1_300px] justify-center md:sticky md:top-8">
          <div
            className="w-full"
            style={{ maxWidth: `calc(80vh * ${painting.image?.ratio ?? 0.8})` }}
          >
            <Picture image={painting.image} alt={painting.name} large label="Painting" />
          </div>
        </div>
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-6">
          <div>
            <h1 className="font-display text-[clamp(40px,4vw,56px)] leading-[1.05] font-medium">
              {painting.name}
            </h1>
            <p className="mt-2 text-[17px] text-muted">
              <ArtistByline artist={artist} rest={[formatYears(painting.year), painting.medium]} />
            </p>
          </div>
          {(painting.moods.length > 0 || painting.styles.length > 0) && (
            <ul className="flex flex-wrap gap-2" aria-label="Moods and styles">
              {painting.moods.map((m) => (
                <li key={m.slug}>
                  <Link
                    href={`/paintings?mood=${m.slug}`}
                    className="inline-flex rounded-full bg-chip px-3 py-1.5 text-[13px] font-medium"
                  >
                    {m.name}
                  </Link>
                </li>
              ))}
              {painting.styles.map((s) => (
                <li key={s.slug}>
                  <Link
                    href={`/paintings?style=${s.slug}`}
                    className="inline-flex rounded-full bg-chip px-3 py-1.5 text-[13px] font-medium"
                  >
                    {s.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2.5">
            <LikeButton
              work={{ kind: "PAINTING", id: painting.id }}
              noun="painting"
              className={`${PILL} aria-pressed:text-accent`}
            />
            <SaveToCollectionButton
              works={[{ kind: "PAINTING", id: painting.id }]}
              noun="painting"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-[18px] text-sm font-semibold text-surface"
            >
              <BookmarkIcon size={16} />
              Save to gallery
            </SaveToCollectionButton>
            <ShareButton title={painting.name} path={path} className={PILL} />
            <SaveButton
              work={{ kind: "PAINTING", id: painting.id }}
              noun="painting"
              iconSize={16}
              className={`${PILL} aria-pressed:text-accent`}
            />
          </div>
          {painting.description && <Description text={painting.description} />}
          <dl className="grid grid-cols-[120px_1fr] gap-x-4 gap-y-2 border-t border-line pt-6 text-[15px]">
            {facts
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
          <PairsWellWith painting={painting.slug} />
        </div>
      </div>
    </>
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
