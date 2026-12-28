import type { ReadingLength } from "@/gql/graphql";
import { getForYou } from "./for-you.data";
import { ForYouFeed } from "./for-you-feed";

/**
 * Under the salon: an endless feed of works, from what the visitor liked; for a guest, or before
 * a first like, what members like most and then everything else; its novels as long to read as
 * `length`. Reads the visitor: render it behind `<Suspense>`.
 */
export async function ForYou({ length }: { length?: ReadingLength }) {
  const page = await getForYou(undefined, length).catch(() => null);
  if (!page?.items.length) return null;
  return (
    <section aria-labelledby="for-you" className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-3 border-t border-ink pt-4">
        <h2 id="for-you" className="font-display text-[clamp(32px,4vw,44px)] leading-none font-medium">
          {page.personal ? "For you" : "More to discover"}
        </h2>
        <p className="text-[15px] text-muted">
          {page.personal
            ? "Works like the ones you liked: like more to steer it."
            : "What members like most, then everything else. Like a few works to make it yours."}
        </p>
      </header>
      <ForYouFeed key={length ?? ""} first={page.items} next={page.next ?? null} length={length} />
    </section>
  );
}

export function ForYouFallback() {
  return <div className="h-[60vh] rounded bg-well" aria-busy="true" />;
}
