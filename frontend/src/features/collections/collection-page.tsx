import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { GlobeIcon, LockIcon } from "@/components/icons";
import { Picture, type PictureImage } from "@/components/picture";
import { ShareButton } from "@/components/share-button";
import { getAccount } from "@/features/accounts/account.data";
import { Avatar } from "@/features/accounts/avatar";
import { TrackList, type ListedTrack } from "@/features/music/track-list";
import { PlayButton } from "@/features/player/play-button";
import { playerTrack } from "@/features/salon/tracks";
import { byline, formatYears, timeAgo } from "@/lib/format";
import { CollectionLike, ItemTools, OwnerActions } from "./collection-tools";
import { getCollection, type CollectionView } from "./collections.data";
import { tileQueue, workTitle, WorkTile } from "./work-tile";

type Item = CollectionView["items"][number];

/** The gallery's tabs: which kinds each shows. */
export const GALLERY_TABS = [
  { slug: "all", label: "All", kinds: null },
  { slug: "paintings", label: "Paintings", kinds: ["PAINTING"] },
  { slug: "music", label: "Music", kinds: ["TRACK"] },
  { slug: "words", label: "Words", kinds: ["POEM", "NOVEL"] },
] as const;
export type GalleryTab = (typeof GALLERY_TABS)[number]["slug"];

export function galleryTab(value: unknown): GalleryTab {
  return GALLERY_TABS.find((t) => t.slug === value)?.slug ?? "all";
}

const PILL =
  "inline-flex h-11 items-center gap-2 rounded-full border border-line-strong bg-surface px-[18px] text-sm font-medium hover:border-ink";

/** The first five paintings, for the cover and the link preview. */
export function coverImages(items: Item[]): { image: PictureImage | null; name: string }[] {
  return items.flatMap((i) =>
    i.item.__typename === "Painting" ? [{ image: i.item.image ?? null, name: i.item.name }] : [],
  ).slice(0, 5);
}

function Cover({ items }: { items: Item[] }) {
  const all = coverImages(items);
  if (!all.length) return null;
  // One picture, a large one and two, or the design's five: never empty cells.
  const cover = all.length >= 5 ? all : all.length >= 3 ? all.slice(0, 3) : all.slice(0, 1);
  const [first, ...rest] = cover;
  const grid =
    cover.length === 5
      ? "sm:grid-cols-[2fr_1fr_1fr] sm:grid-rows-2"
      : cover.length === 3
        ? "sm:grid-cols-[2fr_1fr] sm:grid-rows-2"
        : "";
  return (
    <div
      className={`grid h-[clamp(220px,32vw,368px)] grid-cols-1 gap-2 overflow-hidden rounded ${grid}`}
    >
      <Picture
        image={first!.image}
        alt={first!.name}
        fit="cover"
        large
        className="h-full sm:row-span-2"
      />
      {rest.map((p, i) => (
        <Picture key={i} image={p.image} alt={p.name} fit="cover" className="hidden h-full sm:block" />
      ))}
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <p className="font-display text-[30px] leading-none font-medium tabular-nums">
        {value.toLocaleString("en")}
      </p>
      <p className="mt-1 text-[13px] text-muted">{label}</p>
    </div>
  );
}

/** Public or private, the name, the owner, the counts and the buttons: galleries and playlists. */
function CollectionHeader({
  collection: c,
  signedIn,
  stats,
  curated,
  lead,
}: {
  collection: CollectionView;
  signedIn: boolean;
  stats: [number, string][];
  /** "Curated 12 works", under the owner's name. */
  curated: string;
  /** The first button: a playlist's "Play all". */
  lead?: ReactNode;
}) {
  const isPublic = c.visibility === "PUBLIC";
  const kind = c.type === "PLAYLIST" ? "playlist" : "gallery";
  const path = `/${kind === "playlist" ? "playlists" : "galleries"}/${c.id}`;
  return (
    <header className="grid gap-8 md:grid-cols-[1fr_auto]">
      <div className="flex max-w-[720px] flex-col gap-4">
        <p className="flex flex-wrap items-center gap-3 text-[13px] text-muted">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-chip px-3 py-1 font-medium text-ink">
            {isPublic ? <GlobeIcon size={13} /> : <LockIcon size={13} />}
            {isPublic ? `Public ${kind}` : `Private ${kind}`}
          </span>
          Updated {timeAgo(String(c.updatedAt))}
        </p>
        <h1 className="font-display text-[clamp(40px,5vw,60px)] leading-[1.05] font-medium">
          {c.name}
        </h1>
        {c.description && (
          <p className="text-base leading-[1.7] whitespace-pre-line text-ink-soft">{c.description}</p>
        )}
        <div className="flex items-center gap-3">
          <Avatar name={c.owner.name} src={c.owner.avatar} size={40} />
          <div className="text-sm leading-tight">
            <p className="font-semibold">{c.mine ? "You" : c.owner.name}</p>
            <p className="text-muted">{curated}</p>
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-5 md:items-start">
        <div className="flex gap-8">
          {stats.map(([value, label]) => (
            <Stat key={label} value={value} label={label} />
          ))}
        </div>
        <div className="flex flex-wrap gap-2.5">
          {lead}
          {isPublic && (
            <CollectionLike
              id={c.id}
              type={c.type}
              likes={c.likes}
              liked={c.liked}
              signedIn={signedIn}
            />
          )}
          {isPublic && <ShareButton title={c.name} path={path} className={PILL} />}
          {c.mine && (
            <OwnerActions
              id={c.id}
              type={c.type}
              name={c.name}
              description={c.description ?? null}
              visibility={c.visibility}
            />
          )}
        </div>
      </div>
    </header>
  );
}

/** A member's playlist: its pieces in order, to play through; the owner reorders them here. */
export async function PlaylistPage({ id }: { id: string }) {
  const [playlist, account] = await Promise.all([getCollection(id), getAccount()]);
  if (!playlist) notFound();
  if (playlist.type !== "PLAYLIST") redirect(`/galleries/${playlist.id}`);
  const rows = playlist.items.flatMap((i) => {
    const track = i.item.__typename === "MusicTrack" ? playerTrack(i.item) : undefined;
    if (!track || i.item.__typename !== "MusicTrack") return [];
    const listed: ListedTrack = {
      ...track,
      about: byline(i.item.genres[0]?.name, formatYears(i.item.year)) || undefined,
    };
    return [{ item: i, track: listed }];
  });
  const tracks = rows.map((r) => r.track);
  const minutes = Math.round(tracks.reduce((sum, t) => sum + (t.durationMs ?? 0), 0) / 60_000);
  return (
    <article className="flex flex-col gap-10">
      <CollectionHeader
        collection={playlist}
        signedIn={!!account}
        stats={[
          [playlist.likes, "Likes"],
          [playlist.itemCount, playlist.itemCount === 1 ? "Piece" : "Pieces"],
          [minutes, "Minutes"],
        ]}
        curated={playlist.itemCount === 1 ? "1 piece" : `${playlist.itemCount} pieces`}
        lead={
          tracks[0] && (
            <PlayButton
              track={tracks[0]}
              queue={tracks}
              iconSize={16}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-[22px] text-sm font-semibold text-surface"
            >
              Play all
            </PlayButton>
          )
        }
      />
      {tracks.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-strong px-8 py-16 text-center">
          <p className="font-display text-[28px] font-medium">No music yet</p>
          <p className="mx-auto mt-3 max-w-[440px] text-[15px] leading-relaxed text-muted">
            {playlist.mine
              ? "Press “Add to playlist” on a piece of music to put it here."
              : "This playlist is waiting for its first piece."}
          </p>
        </div>
      ) : (
        <TrackList
          tracks={tracks}
          actions={
            playlist.mine
              ? rows.map((r) => (
                  <ItemTools
                    key={r.item.id}
                    id={playlist.id}
                    work={{ kind: r.item.kind, id: r.item.id }}
                    position={r.item.position}
                    last={r.item.position === playlist.items.length - 1}
                    title={r.track.title}
                    compact
                  />
                ))
              : undefined
          }
        />
      )}
    </article>
  );
}

/** A member's gallery, as the design's "Public gallery" page. The owner also edits it here. */
export async function GalleryPage({ id, tab }: { id: string; tab: GalleryTab }) {
  const [gallery, account] = await Promise.all([getCollection(id), getAccount()]);
  if (!gallery) notFound();
  if (gallery.type !== "GALLERY") redirect(`/playlists/${gallery.id}`);
  const path = `/galleries/${gallery.id}`;
  const kinds = GALLERY_TABS.find((t) => t.slug === tab)!.kinds as readonly string[] | null;
  const shown = kinds ? gallery.items.filter((i) => kinds.includes(i.kind)) : gallery.items;
  const queue = tileQueue(shown.map((i) => i.item));
  const count = (k: readonly string[] | null) =>
    k ? gallery.items.filter((i) => k.includes(i.kind)).length : gallery.items.length;
  return (
    <article className="flex flex-col gap-10">
      <Cover items={gallery.items} />
      <CollectionHeader
        collection={gallery}
        signedIn={!!account}
        stats={[[gallery.likes, "Likes"], [gallery.itemCount, "Works"]]}
        curated={gallery.itemCount === 1 ? "Curated 1 work" : `Curated ${gallery.itemCount} works`}
      />
      <nav aria-label="Kinds of work" className="flex gap-1 overflow-x-auto border-b border-line">
        {GALLERY_TABS.map((t) => {
          const n = count(t.kinds);
          if (t.kinds && !n) return null;
          return (
            <Link
              key={t.slug}
              href={t.slug === "all" ? path : `${path}?show=${t.slug}`}
              scroll={false}
              aria-current={t.slug === tab ? "page" : undefined}
              className="-mb-px border-b-2 border-transparent px-4 py-3 text-[15px] font-medium whitespace-nowrap text-muted aria-[current=page]:border-ink aria-[current=page]:text-ink"
            >
              {t.kinds ? `${t.label} · ${n}` : t.label}
            </Link>
          );
        })}
      </nav>
      {shown.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-strong px-8 py-16 text-center">
          <p className="font-display text-[28px] font-medium">Nothing here yet</p>
          <p className="mx-auto mt-3 max-w-[440px] text-[15px] leading-relaxed text-muted">
            {gallery.mine
              ? "Press “Save to gallery” on a painting, a piece of music, a poem or a novel to put it here."
              : "This gallery is waiting for its first works."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-x-7 gap-y-10">
          {shown.map((i) => (
            <WorkTile
              key={`${i.kind}:${i.id}`}
              item={i.item}
              queue={queue}
              footer={
                gallery.mine && (
                  <ItemTools
                    id={gallery.id}
                    work={{ kind: i.kind, id: i.id }}
                    position={i.position}
                    last={i.position === gallery.items.length - 1}
                    title={workTitle(i.item)}
                  />
                )
              }
            />
          ))}
        </div>
      )}
    </article>
  );
}

/** The page's title, preview picture and whether search engines may list it. */
export async function collectionMetadata(id: string) {
  const c = await getCollection(id);
  if (!c) return null;
  const cover = coverImages(c.items)[0]?.image?.urls;
  const kind = c.type === "PLAYLIST" ? "playlist" : "gallery";
  return {
    title: c.name,
    description: c.description ?? `A ${kind} by ${c.owner.name} on pagesiq.`,
    image: cover?.image ?? cover?.desktopThumb ?? undefined,
    public: c.visibility === "PUBLIC",
  };
}
