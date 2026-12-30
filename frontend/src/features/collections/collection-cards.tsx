import Link from "next/link";
import { LockIcon, PlusIcon } from "@/components/icons";
import { Picture } from "@/components/picture";
import type { CollectionCardFragment, CollectionType } from "@/gql/graphql";
import { timeAgo } from "@/lib/format";
import { NewCollectionButton } from "./collections-dialog";

export const collectionPath = (c: { type: CollectionType; id: string }) =>
  `/${c.type === "PLAYLIST" ? "playlists" : "galleries"}/${c.id}`;

/** A gallery or playlist in a list: up to four of its paintings, its name, and its counts. */
function CollectionCard({ collection: c }: { collection: CollectionCardFragment }) {
  const pictures = c.items.flatMap((i) => ("name" in i.item ? [i.item] : []));
  return (
    <Link href={collectionPath(c)} className="group flex flex-col gap-3">
      <div className="grid aspect-[4/3] grid-cols-2 grid-rows-2 gap-1 overflow-hidden rounded bg-well">
        {pictures.length === 0 ? (
          <span className="col-span-2 row-span-2 flex items-end p-5 font-display text-[28px] leading-tight text-muted">
            {c.type === "PLAYLIST" ? "Playlist" : "Gallery"}
          </span>
        ) : (
          [0, 1, 2, 3].map((i) =>
            pictures[i] ? (
              <Picture
                key={i}
                image={pictures[i]!.image}
                alt=""
                fit="cover"
                className={`h-full ${pictures.length === 1 ? "col-span-2 row-span-2" : ""}`}
              />
            ) : (
              pictures.length > 1 && <div key={i} className="h-full bg-chip" />
            ),
          )
        )}
      </div>
      <div>
        <h3 className="font-display text-[22px] leading-tight font-medium group-hover:underline">
          {c.name}
        </h3>
        <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[13px] text-muted">
          {c.visibility === "PRIVATE" && <LockIcon size={12} />}
          {c.visibility === "PRIVATE" ? "Private" : "Public"} ·{" "}
          {c.itemCount} {c.type === "PLAYLIST" ? "piece" : "work"}
          {c.itemCount === 1 ? "" : "s"}
          {c.likes > 0 && ` · ${c.likes === 1 ? "1 like" : `${c.likes} likes`}`} · updated{" "}
          {timeAgo(String(c.updatedAt))}
        </p>
      </div>
    </Link>
  );
}

/** Your galleries (or playlists), with "New" first. */
export function CollectionCards({
  type,
  collections,
}: {
  type: CollectionType;
  collections: CollectionCardFragment[];
}) {
  const noun = type === "PLAYLIST" ? "playlist" : "gallery";
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-x-7 gap-y-10 pt-8">
      <NewCollectionButton
        type={type}
        className="flex aspect-[4/3] flex-col items-center justify-center gap-3 rounded border border-dashed border-line-strong text-[15px] font-medium hover:border-ink"
      >
        <PlusIcon size={22} />
        New {noun}
      </NewCollectionButton>
      {collections.map((c) => (
        <CollectionCard key={c.id} collection={c} />
      ))}
    </div>
  );
}
