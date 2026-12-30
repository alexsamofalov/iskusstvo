"use client";

import { useCallback, useEffect, useRef } from "react";
import { InfiniteEnd, useInfinite } from "@/components/infinite";
import type { CollectionEntryFragment } from "@/gql/graphql";
import { ItemTools } from "./collection-tools";
import { galleryItems } from "./collections.actions";
import { GALLERY_PAGE } from "./limits";
import { tileQueue, workTitle, WorkTile } from "./work-tile";

const entryKey = (i: CollectionEntryFragment) => `${i.kind}:${i.id}`;

/**
 * A gallery's works of one tab, and more as the reader scrolls. When the gallery changes
 * (`version`: the owner moved or removed a work), the works already shown load again in their
 * new order, and the reader stays where they were.
 */
export function GalleryWorks({
  id,
  kinds,
  first,
  total,
  version,
  owner,
}: {
  id: string;
  kinds: readonly string[] | null;
  first: CollectionEntryFragment[];
  /** How many works the tab holds. */
  total: number;
  version: string;
  /** For the owner, the gallery's size: each work gets tools to move or remove it. */
  owner: { count: number } | null;
}) {
  const cursor = (shown: number) => (shown < total ? shown : null);
  const load = useCallback(
    async (offset: number) => {
      const items = await galleryItems(id, kinds, offset, GALLERY_PAGE);
      return items && { items, next: offset + GALLERY_PAGE < total ? offset + GALLERY_PAGE : null };
    },
    [id, kinds, total],
  );
  const works = useInfinite({ first, next: cursor(first.length), load, key: entryKey });

  const seen = useRef(version);
  const { items, reset } = works;
  const shown = items.length;
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    void galleryItems(id, kinds, 0, Math.max(GALLERY_PAGE, shown)).then(
      (again) => again && reset(again, again.length < total ? again.length : null),
    );
    // Only a new version loads again; the count shown is read as it was then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  const queue = tileQueue(items.map((i) => i.item));
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-x-7 gap-y-10">
        {items.map((i) => (
          <WorkTile
            key={entryKey(i)}
            item={i.item}
            queue={queue}
            footer={
              owner && (
                <ItemTools
                  id={id}
                  work={{ kind: i.kind, id: i.id }}
                  position={i.position}
                  last={i.position === owner.count - 1}
                  title={workTitle(i.item)}
                />
              )
            }
          />
        ))}
      </div>
      {total > GALLERY_PAGE && (
        <InfiniteEnd
          end={works.end}
          state={works.state}
          more={() => void works.more()}
          done={works.next === null}
          doneText="That’s every work here."
        />
      )}
    </>
  );
}
