import Link from "next/link";
import type { ReactNode } from "react";
import { Picture } from "@/components/picture";
import { readableBook } from "@/lib/books";
import { byline, formatYears } from "@/lib/format";
import { poemOpening, poemText } from "@/lib/text";
import { getLibrary } from "./library.data";

const STEP = 24;

export async function Library({
  mood,
  first,
  continueReading,
}: {
  mood?: string;
  first: number;
  /** A signed-in reader's open books, above the shelves. */
  continueReading?: ReactNode;
}) {
  const shelf = await getLibrary(mood, first);
  const link = (next: { mood?: string; first?: number }) => {
    const params = new URLSearchParams();
    const m = "mood" in next ? next.mood : mood;
    if (m) params.set("mood", m);
    if (next.first && next.first > STEP) params.set("n", String(next.first));
    return params.size ? `/library?${params}` : "/library";
  };
  const more = first < 96 && (shelf.novelTotal > first || shelf.poemTotal > first);
  return (
    <div className="flex flex-col gap-14">
      <header className="flex flex-col gap-6">
        <div>
          <h1 className="font-display text-[clamp(48px,5vw,64px)] leading-none font-medium">Library</h1>
          <p className="mt-3 text-[17px] text-muted">
            Novels to read here, in English, and poems to read aloud.
          </p>
        </div>
        <nav aria-label="Moods" className="flex flex-wrap gap-2">
          {shelf.moods.map(({ mood: m, works }) => {
            const on = m.slug === mood;
            return (
              <Link
                key={m.slug}
                href={link({ mood: on ? undefined : m.slug })}
                scroll={false}
                aria-current={on ? "true" : undefined}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium ${on ? "bg-ink text-surface" : "bg-chip"}`}
              >
                {m.name}
                <span className="opacity-60">{works}</span>
              </Link>
            );
          })}
        </nav>
      </header>
      {continueReading}
      <section aria-labelledby="novels" className="flex flex-col gap-6">
        <h2 id="novels" className="border-t border-ink pt-3.5 font-display text-[34px] font-medium">
          Novels <span className="text-xl text-subtle">{shelf.novelTotal}</span>
        </h2>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-6 gap-y-10">
          {shelf.novels.map((novel) => {
            const book = readableBook(novel);
            const card = (
              <>
                {novel.image ? (
                  <Picture image={novel.image} alt="" fit="cover" className="aspect-[2/3] rounded-sm shadow-book" />
                ) : (
                  <div className="flex aspect-[2/3] flex-col justify-between rounded-sm border border-line bg-surface p-5 shadow-book">
                    <span className="font-display text-[22px] leading-[1.15] font-medium italic">{novel.title}</span>
                    <span className="text-xs tracking-[0.08em] text-subtle uppercase">{novel.artists[0]?.name}</span>
                  </div>
                )}
                <div className="mt-3">
                  <div className="font-display text-xl leading-tight font-semibold">{novel.title}</div>
                  <div className="mt-0.5 text-[13px] text-muted">
                    {byline(novel.artists[0]?.name, formatYears(novel.year))}
                  </div>
                </div>
              </>
            );
            return (
              <li key={novel.slug}>
                {book ? (
                  <Link href={`/read/${book}`} aria-label={`Read ${novel.title}`}>
                    {card}
                  </Link>
                ) : (
                  card
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-labelledby="poems" className="flex flex-col gap-6">
        <h2 id="poems" className="border-t border-ink pt-3.5 font-display text-[34px] font-medium">
          Poems <span className="text-xl text-subtle">{shelf.poemTotal}</span>
        </h2>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(320px,100%),1fr))] gap-x-8">
          {shelf.poems.map((poem) => (
            <li key={poem.slug} className="border-b border-line">
              <Link href={`/poems/${poem.slug}`} className="flex flex-col gap-1 py-4">
                <span className="font-display text-[22px] leading-tight font-semibold">{poem.title}</span>
                <span className="truncate font-display text-[17px] text-ink-soft italic">
                  {poemOpening(poemText(poem.texts), 1)[0]}
                </span>
                <span className="text-[13px] text-muted">
                  {byline(poem.artists[0]?.name, formatYears(poem.year))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {more && (
        <Link
          href={link({ first: first + STEP })}
          scroll={false}
          className="inline-flex h-11 items-center self-center rounded-full border border-ink px-6 text-sm font-medium"
        >
          Show more
        </Link>
      )}
    </div>
  );
}
