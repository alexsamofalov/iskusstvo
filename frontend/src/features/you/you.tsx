import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { LikeButton, SaveButton } from "@/components/work-state";
import type { WorkKind } from "@/gql/graphql";
import { Avatar } from "@/features/accounts/avatar";
import { getAccount } from "@/features/accounts/account.data";
import { CollectionCards } from "@/features/collections/collection-cards";
import { getMyCollections } from "@/features/collections/collections.data";
import { tileQueue, WorkTile } from "@/features/collections/work-tile";
import { YourReading } from "@/features/reader/reading-shelf";
import { getSaved } from "./you.data";

export const YOU_TABS = [
  { slug: "favorites", label: "Favorites" },
  { slug: "liked", label: "Liked" },
  { slug: "galleries", label: "Galleries" },
  { slug: "playlists", label: "Playlists" },
  { slug: "reading", label: "Reading" },
] as const;
export type YouTab = (typeof YOU_TABS)[number]["slug"];

const KINDS: { kind: WorkKind; label: string }[] = [
  { kind: "PAINTING", label: "Paintings" },
  { kind: "TRACK", label: "Music" },
  { kind: "POEM", label: "Poems" },
  { kind: "NOVEL", label: "Novels" },
  { kind: "ARTIST", label: "Artists" },
];

const PAGE = 48;
const MAX = 480;

export interface YouParams {
  tab: YouTab;
  kind?: WorkKind;
  shown: number;
}

/** Reads `?tab=liked&kind=painting&n=96` into what the page shows; anything odd means the default. */
export function youParams(params: Record<string, string | string[] | undefined>): YouParams {
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const tab = YOU_TABS.find((t) => t.slug === one(params.tab))?.slug ?? "favorites";
  const kind = KINDS.find((k) => k.kind.toLowerCase() === one(params.kind))?.kind;
  const n = Number(one(params.n));
  const shown = Number.isInteger(n) && n > PAGE ? Math.min(MAX, n - (n % PAGE)) : PAGE;
  return { tab, kind, shown };
}

function href(p: Partial<YouParams> & { tab: YouTab }): string {
  const q = new URLSearchParams();
  if (p.tab !== "favorites") q.set("tab", p.tab);
  if (p.kind) q.set("kind", p.kind.toLowerCase());
  if (p.shown && p.shown > PAGE) q.set("n", String(p.shown));
  const s = q.toString();
  return s ? `/you?${s}` : "/you";
}

const NOUN: Record<WorkKind, string> = {
  PAINTING: "painting",
  TRACK: "piece",
  POEM: "poem",
  NOVEL: "novel",
  ARTIST: "artist",
};

const MARK =
  "inline-flex min-h-9 items-center gap-1.5 self-start rounded-full text-[13px] font-medium text-muted hover:text-ink aria-pressed:text-accent";

/** Your page: what you saved and what you liked. A guest is sent to sign in first. */
export async function You({ params }: { params: YouParams }) {
  const account = await getAccount();
  if (!account) redirect(`/sign-in?next=${encodeURIComponent(href(params))}`);
  return (
    <>
      <header className="flex items-center gap-5 pb-8">
        <Avatar name={account.name} src={account.avatar} size={72} />
        <div>
          <h1 className="font-display text-[52px] leading-none font-medium">{account.name}</h1>
          <p className="mt-2 text-[15px] text-muted">
            Your favorites, likes, galleries, playlists and books.{" "}
            <Link href="/account" className="font-medium text-accent hover:underline">
              Account settings
            </Link>
          </p>
        </div>
      </header>
      <nav aria-label="Your lists" className="flex gap-2 overflow-x-auto border-b border-line">
        {YOU_TABS.map((t) => (
          <Link
            key={t.slug}
            href={href({ tab: t.slug })}
            aria-current={t.slug === params.tab ? "page" : undefined}
            className="-mb-px border-b-2 border-transparent px-4 py-3 text-[15px] font-medium whitespace-nowrap text-muted aria-[current=page]:border-ink aria-[current=page]:text-ink"
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {params.tab === "galleries" ? (
        <Collections type="GALLERY" />
      ) : params.tab === "playlists" ? (
        <Collections type="PLAYLIST" />
      ) : params.tab === "reading" ? (
        <YourReading />
      ) : (
        <SavedList params={params} />
      )}
    </>
  );
}

async function SavedList({ params }: { params: YouParams }) {
  const list = params.tab === "liked" ? "likes" : "favorites";
  const saved = await getSaved(list, params.kind, params.shown);
  if (!saved) return null;
  const queue = tileQueue(saved.items.map((s) => s.item));
  return (
    <section className="pt-6">
      <ul className="flex flex-wrap gap-2 pb-8" aria-label="Kinds">
        <KindChip on={!params.kind} href={href({ tab: params.tab })}>
          All
        </KindChip>
        {KINDS.map((k) => (
          <KindChip key={k.kind} on={params.kind === k.kind} href={href({ tab: params.tab, kind: k.kind })}>
            {k.label}
          </KindChip>
        ))}
      </ul>
      {saved.items.length === 0 ? (
        <Empty list={list} filtered={!!params.kind} />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-x-7 gap-y-10">
          {saved.items.map((s) => {
            const work = { kind: s.kind, id: s.id };
            const noun = NOUN[s.kind];
            return (
              <WorkTile
                key={`${s.kind}:${s.id}`}
                item={s.item}
                queue={queue}
                footer={
                  list === "favorites" ? (
                    <SaveButton work={work} noun={noun} iconSize={15} className={MARK} />
                  ) : (
                    <LikeButton work={work} noun={noun} iconSize={15} className={MARK} />
                  )
                }
              />
            );
          })}
        </div>
      )}
      {saved.more && params.shown < MAX && (
        <div className="mt-12 flex justify-center">
          <Link
            href={href({ ...params, shown: params.shown + PAGE })}
            scroll={false}
            className="inline-flex h-11 items-center rounded-full border border-line-strong px-6 text-sm font-medium hover:border-ink"
          >
            Show more
          </Link>
        </div>
      )}
    </section>
  );
}

async function Collections({ type }: { type: "GALLERY" | "PLAYLIST" }) {
  const collections = await getMyCollections(type);
  if (!collections) return null;
  return <CollectionCards type={type} collections={collections} />;
}

function KindChip({ on, href, children }: { on: boolean; href: string; children: ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        aria-current={on ? "page" : undefined}
        className="inline-flex h-9 items-center rounded-full bg-chip px-4 text-[13px] font-medium aria-[current=page]:bg-ink aria-[current=page]:text-surface"
      >
        {children}
      </Link>
    </li>
  );
}

function Empty({ list, filtered }: { list: "favorites" | "likes"; filtered: boolean }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong px-8 py-16 text-center">
      <p className="font-display text-[28px] font-medium">
        {filtered ? "None of these yet" : list === "favorites" ? "Nothing saved yet" : "No likes yet"}
      </p>
      <p className="mx-auto mt-3 max-w-[440px] text-[15px] leading-relaxed text-muted">
        {list === "favorites"
          ? "Press Save on a painting, a piece of music, a poem, a novel or an artist, and it waits for you here."
          : "The paintings, music, poems, novels and artists you give a heart to gather here."}
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex h-11 items-center rounded-full bg-ink px-6 text-sm font-medium text-surface"
      >
        Go to today’s salon
      </Link>
    </div>
  );
}

export function YouFallback() {
  return <div className="h-[60vh]" aria-busy="true" />;
}
