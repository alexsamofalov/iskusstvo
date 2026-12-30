import Link from "next/link";
import { FilterChips } from "@/components/filter-chips";
import type { SalonTrackFragment } from "@/gql/graphql";
import { playerTrack } from "@/features/salon/tracks";
import { centuryTerms, formatCentury, parseCentury } from "@/lib/filters";
import { byline, formatYears } from "@/lib/format";
import { SearchBox } from "@/features/search/search-box";
import { SearchChips } from "@/features/search/search-chips";
import { getListening, type MusicChoice } from "./music.data";
import { NowPlaying } from "./now-playing";
import { TrackList, type ListedTrack } from "./track-list";

// Soft backgrounds for composers without a portrait, picked by name so each keeps one.
const AVATARS = ["bg-avatar", "bg-chip", "bg-well", "bg-placeholder"];

function listed(track: SalonTrackFragment): ListedTrack | undefined {
  const base = playerTrack(track);
  if (!base) return undefined;
  const kind = track.genres[0]?.name ?? track.styles[0]?.name;
  return { ...base, about: byline(kind, formatYears(track.year)) || undefined };
}

/** The choice as search parameters. */
function paramsOf(next: MusicChoice) {
  const params = new URLSearchParams();
  if (next.composer) params.set("composer", next.composer);
  if (next.mood) params.set("mood", next.mood);
  if (next.country) params.set("country", next.country);
  if (next.century !== undefined) params.set("century", String(next.century));
  if (next.q) params.set("q", next.q);
  return params;
}

/** A link to this page with one choice changed; the same value again clears it. */
function href<K extends keyof MusicChoice>(current: MusicChoice, key: K, value: MusicChoice[K]) {
  const params = paramsOf({ ...current, [key]: current[key] === value ? undefined : value });
  return params.size ? `/music?${params}` : "/music";
}

export async function Listen(current: MusicChoice) {
  const { mood, composer, country, century, q } = current;
  const room = await getListening(current);
  const tracks = room.tracks.map(listed).filter((t): t is ListedTrack => t !== undefined);
  const moodName = room.moods.find((m) => m.mood.slug === mood)?.mood.name;
  const composerName =
    room.artist?.name ?? room.composers.find((c) => c.artist.slug === composer)?.artist.name;
  const searched = q ? `“${q}”` : undefined;
  const countryName = room.countries.find((c) => c.term.slug === country)?.term.name;
  const when = century === undefined ? undefined : formatCentury(century);
  const filtered = Boolean(mood || composer || country || century || q);
  return (
    <div className="flex flex-wrap items-start gap-12">
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-10">
        <header>
          <h1 className="font-display text-[clamp(48px,5vw,64px)] leading-none font-medium">Listen</h1>
          <p className="mt-3 text-[17px] text-muted">
            Classical works, gathered by mood and by composer.
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <SearchBox
              kind="TRACK"
              params={Object.fromEntries(paramsOf(current))}
              query={q}
              artistParam="composer"
              noun={["piece", "pieces"]}
              placeholder="Search composers and pieces"
            />
            <SearchChips
              chips={[
                ...(composer ? [{ label: composerName ?? composer, clear: href(current, "composer", composer) }] : []),
                ...(searched ? [{ label: searched, clear: href(current, "q", q) }] : []),
              ]}
            />
          </div>
        </header>
        <section aria-labelledby="composers" className="flex flex-col gap-4">
          <h2 id="composers" className="text-[13px] font-medium tracking-[0.1em] text-subtle uppercase">
            Composers
          </h2>
          <ul className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
            {room.composers.map(({ artist, tracks: count }, i) => {
              const on = artist.slug === composer;
              const portrait = artist.images[0];
              return (
                <li key={artist.slug}>
                  <Link
                    href={href(current, "composer", artist.slug)}
                    scroll={false}
                    aria-current={on ? "true" : undefined}
                    title={`${artist.name}: ${count} pieces`}
                    className="flex w-[92px] flex-none flex-col items-center gap-2 text-center text-sm"
                  >
                    <span
                      className={`relative flex size-[72px] items-center justify-center overflow-hidden rounded-full font-display text-[28px] font-semibold ${AVATARS[i % AVATARS.length]} ${on ? "ring-2 ring-ink ring-offset-2 ring-offset-page" : ""}`}
                      style={{ backgroundColor: portrait?.dominantColor ?? undefined }}
                    >
                      {portrait?.urls.desktopThumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={portrait.urls.desktopThumb}
                          alt=""
                          className="absolute inset-0 size-full object-cover"
                        />
                      ) : (
                        artist.name.charAt(0)
                      )}
                    </span>
                    <span className={`leading-tight ${on ? "font-semibold" : ""}`}>
                      {artist.name.split(" ").pop()}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
        <div className="flex flex-col gap-3">
          <FilterChips
            label="Country"
            terms={room.countries}
            current={country}
            link={(c) => href(current, "country", c ?? country)}
          />
          <FilterChips
            label="Century"
            terms={centuryTerms(room.centuries)}
            current={century === undefined ? undefined : String(century)}
            link={(c) => href(current, "century", c === undefined ? century : parseCentury(c))}
          />
        </div>
        <nav aria-label="Moods" className="flex flex-wrap gap-2">
          {room.moods.map(({ mood: m, tracks: count }) => {
            const on = m.slug === mood;
            return (
              <Link
                key={m.slug}
                href={href(current, "mood", m.slug)}
                scroll={false}
                aria-current={on ? "true" : undefined}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium ${on ? "bg-ink text-surface" : "bg-chip"}`}
              >
                {m.name}
                <span className="opacity-60">{count}</span>
              </Link>
            );
          })}
        </nav>
        <section aria-labelledby="works" className="flex flex-col gap-4">
          <h2 id="works" className="font-display text-[34px] font-medium">
            {byline(
              moodName,
              composerName,
              searched,
              countryName,
              when,
              filtered ? undefined : "All music",
              `${room.total} works`,
            )}
          </h2>
          {composer && composerName && (
            <Link href={`/artists/${composer}`} className="-mt-2 text-sm font-medium text-accent">
              About {composerName} and all their works →
            </Link>
          )}
          {tracks.length ? (
            <TrackList tracks={tracks} />
          ) : (
            <p className="text-muted">
              Nothing to play here yet.{" "}
              <Link href="/music" className="text-accent">
                See all music
              </Link>
            </p>
          )}
          {room.total > tracks.length && (
            <p className="text-sm text-subtle">
              The first {tracks.length} of {room.total}. Pick a mood or a composer to see others.
            </p>
          )}
        </section>
      </div>
      <div className="min-w-0 flex-[1_1_300px] lg:flex-[0_1_360px]">
        <NowPlaying first={tracks[0]} queue={tracks} />
      </div>
    </div>
  );
}
