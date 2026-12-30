import Link from "next/link";
import { notFound } from "next/navigation";
import { Picture } from "@/components/picture";
import { ShareButton } from "@/components/share-button";
import { LikeButton, SaveButton } from "@/components/work-state";
import { BookIcon } from "@/components/icons";
import type { ArtistPageQuery } from "@/gql/graphql";
import { PlayButton } from "@/features/player/play-button";
import type { PlayerTrack } from "@/features/player/player";
import { playerTrack } from "@/features/salon/tracks";
import { readableBook } from "@/lib/books";
import { byline, formatDuration, formatYears, lifeYears } from "@/lib/format";
import { capitalize, poemOpening, poemText } from "@/lib/text";
import { getArtist } from "./artist.data";
import { timeline } from "./timeline";

const ARTIST_PILL =
  "inline-flex h-11 items-center gap-2 rounded-full border border-line-strong bg-surface px-[18px] text-sm font-medium aria-pressed:text-accent";

type Artist = NonNullable<ArtistPageQuery["artist"]>;
type Year = { from: number; to: number; circa: boolean } | null | undefined;

/** One of the artist's works on the timeline, whatever its kind. */
type Creation =
  | { kind: "painting"; key: string; year: Year; painting: Artist["paintings"][number] }
  | { kind: "music"; key: string; year: Year; track: PlayerTrack; title: string }
  | { kind: "poem"; key: string; year: Year; poem: Artist["poems"][number] }
  | { kind: "novel"; key: string; year: Year; novel: Artist["novels"][number]; book?: string };

const KINDS = [
  { slug: "paintings", label: "Paintings", kind: "painting" },
  { slug: "music", label: "Music", kind: "music" },
  { slug: "poems", label: "Poems", kind: "poem" },
  { slug: "novels", label: "Novels", kind: "novel" },
] as const;

/** What can be shown of the artist's works: paintings with a picture, music that plays, every poem and novel. */
function creations(artist: Artist): Creation[] {
  return [
    ...artist.paintings
      .filter((p) => p.image?.urls.desktopThumb)
      .map((p) => ({ kind: "painting" as const, key: `p:${p.slug}`, year: p.year, painting: p })),
    ...artist.musicTracks.flatMap((t) => {
      const track = playerTrack(t);
      return track ? [{ kind: "music" as const, key: `m:${t.slug}`, year: t.year, track, title: t.title }] : [];
    }),
    ...artist.poems.map((p) => ({ kind: "poem" as const, key: `o:${p.slug}`, year: p.year, poem: p })),
    ...artist.novels.map((n) => ({
      kind: "novel" as const,
      key: `n:${n.slug}`,
      year: n.year,
      novel: n,
      book: readableBook(n),
    })),
  ];
}

const ROW = "flex items-center gap-3.5 border-b border-line py-3 last:border-b-0";

function Row({ creation, queue }: { creation: Creation; queue: PlayerTrack[] }) {
  switch (creation.kind) {
    case "music":
      return (
        <div className={ROW}>
          <PlayButton
            track={creation.track}
            queue={queue}
            iconSize={12}
            className="flex size-10 flex-none items-center justify-center rounded-full border border-line-strong"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{creation.title}</span>
            <span className="block text-[13px] text-subtle">
              {byline("Music", formatYears(creation.year))}
            </span>
          </span>
          <span className="text-sm text-muted tabular-nums">
            {formatDuration(creation.track.durationMs)}
          </span>
        </div>
      );
    case "poem":
      return (
        <Link href={`/poems/${creation.poem.slug}`} className={ROW}>
          <span className="flex size-10 flex-none items-center justify-center rounded-full bg-chip font-display text-lg italic">
            ¶
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{creation.poem.title}</span>
            <span className="block truncate font-display text-[15px] text-ink-soft italic">
              {poemOpening(poemText(creation.poem.texts), 1)[0] ?? "Poem"}
            </span>
          </span>
        </Link>
      );
    case "novel": {
      const body = (
        <>
          <span className="flex size-10 flex-none items-center justify-center rounded-full bg-chip">
            <BookIcon />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-xl font-semibold italic">
              {creation.novel.title}
            </span>
            <span className="block text-[13px] text-subtle">
              {byline("Novel", formatYears(creation.year))}
            </span>
          </span>
          {creation.book && <span className="text-sm font-medium text-accent">Read</span>}
        </>
      );
      return creation.book ? (
        <Link href={`/read/${creation.book}`} className={ROW}>
          {body}
        </Link>
      ) : (
        <div className={ROW}>{body}</div>
      );
    }
    case "painting":
      return null;
  }
}

/** The artist's works by year, latest first: pictures as a row of tiles, the rest as lines. */
function Timeline({ works, queue }: { works: Creation[]; queue: PlayerTrack[] }) {
  return (
    <ol className="relative flex flex-col gap-10 border-l border-line pl-6 sm:pl-10">
      {timeline(works).map(({ year, works: inYear }) => {
        const paintings = inYear.filter((w) => w.kind === "painting");
        const rest = inYear.filter((w) => w.kind !== "painting");
        return (
          <li key={year ?? "undated"} className="relative md:grid md:grid-cols-[120px_1fr] md:gap-8">
            <span
              className="absolute top-3 -left-[29px] size-2.5 rounded-full border-2 border-page bg-ink sm:-left-[45px]"
              aria-hidden="true"
            />
            <h3 className="mb-4 font-display text-[34px] leading-none font-medium md:sticky md:top-6 md:mb-0 md:self-start">
              {year ?? "Undated"}
            </h3>
            <div className="min-w-0">
            {paintings.length > 0 && (
              <ul className="mb-4 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-5 gap-y-6">
                {paintings.map((w) => (
                  <li key={w.key}>
                    <Link href={`/paintings/${w.painting.slug}`} className="group block">
                      <Picture
                        image={w.painting.image}
                        alt={w.painting.name}
                        fit="cover"
                        className="aspect-[4/5] rounded-sm transition-shadow group-hover:shadow-frame"
                      />
                      <span className="mt-2 block font-display text-lg leading-tight font-semibold">
                        {w.painting.name}
                      </span>
                      <span className="block text-[13px] text-muted">
                        {byline(formatYears(w.year), w.painting.medium)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {rest.length > 0 && (
              <div className="max-w-[760px]">
                {rest.map((w) => (
                  <Row key={w.key} creation={w} queue={queue} />
                ))}
              </div>
            )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export async function ArtistPage({ slug, show }: { slug: string; show?: string }) {
  const artist = await getArtist(slug);
  if (!artist) notFound();
  const all = creations(artist);
  const counts = KINDS.map((k) => ({ ...k, count: all.filter((w) => w.kind === k.kind).length })).filter(
    (k) => k.count > 0,
  );
  const chosen = counts.find((k) => k.slug === show);
  const works = chosen ? all.filter((w) => w.kind === chosen.kind) : all;
  // "Play" on one piece queues the artist's music in timeline order.
  const queue = timeline(all)
    .flatMap((g) => g.works)
    .flatMap((w) => (w.kind === "music" ? [w.track] : []));
  const portrait = artist.images[0];
  const years = lifeYears(artist.birthYear, artist.deathYear);
  const [first, ...more] = artist.biography?.split(/\n\s*\n/) ?? [];
  const path = `/artists/${artist.slug}`;
  return (
    <div className="flex flex-col gap-14">
      <header className="flex flex-wrap items-start gap-x-10 gap-y-6">
        {portrait && (
          <div className="w-40 flex-none sm:w-52">
            <Picture image={portrait} alt={artist.name} large fit="cover" className="aspect-[4/5] rounded shadow-frame" />
          </div>
        )}
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-5">
          <div>
            {artist.professions.length > 0 && (
              <p className="text-[13px] font-medium tracking-[0.12em] text-subtle uppercase">
                {artist.professions.slice(0, 3).map((p) => p.name).join(" · ")}
              </p>
            )}
            <h1 className="mt-2 font-display text-[clamp(44px,5vw,68px)] leading-[1.02] font-medium">
              {artist.name}
            </h1>
            {years && <p className="mt-2 font-display text-2xl text-muted">{years}</p>}
          </div>
          <div className="flex flex-wrap gap-2.5">
            <LikeButton
              work={{ kind: "ARTIST", id: artist.id }}
              noun="artist"
              className={ARTIST_PILL}
            />
            <SaveButton
              work={{ kind: "ARTIST", id: artist.id }}
              noun="artist"
              iconSize={16}
              className={ARTIST_PILL}
            />
          </div>
          {artist.professions.length > 3 && (
            <ul className="flex flex-wrap gap-2" aria-label="Kinds of artist">
              {artist.professions.map((p) => (
                <li key={p.slug} className="rounded-full bg-chip px-3 py-1.5 text-[13px] font-medium">
                  {capitalize(p.name)}
                </li>
              ))}
            </ul>
          )}
          {first && (
            <div className="flex max-w-[720px] flex-col gap-3 text-base leading-[1.7] text-ink-soft">
              <p>{first}</p>
              {more.length > 0 && (
                <details className="group">
                  <summary className="cursor-pointer list-none text-sm font-medium text-accent group-open:hidden">
                    Read more
                  </summary>
                  {more.map((p, i) => (
                    <p key={i} className="mt-3">
                      {p}
                    </p>
                  ))}
                </details>
              )}
            </div>
          )}
          <ShareButton
            title={artist.name}
            path={path}
            className="inline-flex h-11 items-center gap-2 self-start rounded-full border border-line-strong bg-surface px-[18px] text-sm font-medium"
          />
        </div>
      </header>
      {all.length > 0 && (
        <section aria-labelledby="creations" className="flex flex-col gap-8">
          <div className="flex flex-wrap items-end justify-between gap-4 border-t border-ink pt-3.5">
            <h2 id="creations" className="font-display text-[34px] font-medium">
              Creations <span className="text-xl text-subtle">{works.length}</span>
            </h2>
            {counts.length > 1 && (
              <nav aria-label="Show" className="flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-well p-1">
                {[{ slug: undefined, label: "All", count: all.length }, ...counts].map((k) => {
                  const on = k.slug === chosen?.slug;
                  return (
                    <Link
                      key={k.label}
                      href={k.slug ? `${path}?show=${k.slug}` : path}
                      scroll={false}
                      aria-current={on ? "page" : undefined}
                      className={`inline-flex min-h-10 flex-none items-center gap-1.5 rounded-full px-4 text-sm font-medium ${on ? "bg-surface text-ink shadow-sm" : "text-muted"}`}
                    >
                      {k.label}
                      <span className="opacity-60">{k.count}</span>
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>
          <Timeline works={works} queue={queue} />
        </section>
      )}
    </div>
  );
}

export async function artistTitle(slug: string) {
  const artist = await getArtist(slug);
  return artist && byline(artist.name, lifeYears(artist.birthYear, artist.deathYear));
}
