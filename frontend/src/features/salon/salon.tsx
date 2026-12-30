import Link from "next/link";
import { AccountButton } from "@/components/accounts";
import { FilterMenu } from "@/components/filter-menu";
import type { ReadingLength } from "@/gql/graphql";
import { menuOptions } from "@/lib/filters";
import { formatDay } from "@/lib/format";
import { LENGTHS, lengthSlug } from "@/lib/reading-length";
import { DialogueCard } from "./dialogue-card";
import { KINDS, shows, type Kind } from "./kinds";
import { MusicCard } from "./music-card";
import { NovelCard } from "./novel-card";
import { PaintingCard } from "./painting-card";
import { PoemCard } from "./poem-card";
import { getSalon } from "./salon.data";
import { SetCard } from "./set-card";

/** Today's salon: the header with its filters, then the cards, numbered as they appear. */
export async function Salon({
  kind,
  mood,
  length,
}: {
  kind: Kind;
  mood: string | undefined;
  /** The novel as long to read as this. */
  length?: ReadingLength;
}) {
  const { salon, moods } = await getSalon(mood, length);
  let n = 0;
  const cards = [
    shows(kind, "painting") && salon.painting && (
      <PaintingCard key="painting" number={++n} painting={salon.painting} />
    ),
    shows(kind, "music") && salon.track && (
      <MusicCard key="music" number={++n} track={salon.track} />
    ),
    shows(kind, "poem") && salon.poem && <PoemCard key="poem" number={++n} poem={salon.poem} />,
    shows(kind, "dialogue") && salon.dialogue.length === 2 && (
      <DialogueCard key="dialogue" number={++n} paintings={salon.dialogue} mood={salon.mood?.name} />
    ),
    shows(kind, "novel") && salon.novel && (
      <NovelCard key="novel" number={++n} novel={salon.novel} />
    ),
    shows(kind, "set") && salon.mood && (
      <SetCard key="set" number={++n} set={salon.set} mood={salon.mood.name} />
    ),
  ].filter(Boolean);
  /** This page with some of its choices changed. */
  const link = (change: { show?: Kind; mood?: string; length?: ReadingLength }) => {
    const next = { show: kind, mood, length, ...change };
    const params = new URLSearchParams();
    if (next.show) params.set("show", next.show);
    if (next.mood) params.set("mood", next.mood);
    if (next.length) params.set("length", lengthSlug(next.length));
    return params.size ? `/?${params}` : "/";
  };
  const query = (k: Kind) => link({ show: k });
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-7">
        <div className="min-w-0 flex-[1_1_480px]">
          <p className="mb-2.5 text-[13px] font-medium tracking-[0.12em] text-subtle uppercase">
            {formatDay(salon.date)}
          </p>
          <h1 className="font-display text-[clamp(48px,6vw,72px)] leading-none font-medium">
            Today&rsquo;s salon
          </h1>
          <p className="mt-3.5 max-w-[520px] text-[17px] leading-relaxed text-muted">
            Paintings, music and words, hung side by side, picked fresh each day by our curators.
          </p>
        </div>
        <div className="flex max-w-full min-w-0 flex-col items-start gap-3.5 sm:items-end">
          <nav aria-label="Show" className="flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-well p-1">
            {KINDS.map((k) => {
              const on = k.slug === kind;
              return (
                <Link
                  key={k.label}
                  href={query(k.slug)}
                  scroll={false}
                  aria-current={on ? "page" : undefined}
                  className={`inline-flex min-h-10 flex-none items-center rounded-full px-[18px] text-sm font-medium ${on ? "bg-surface text-ink shadow-sm" : "text-muted"}`}
                >
                  {k.label}
                </Link>
              );
            })}
          </nav>
          <div role="group" aria-label="Filters" className="flex flex-wrap gap-2 sm:justify-end">
            <FilterMenu
              label="Mood"
              options={menuOptions(
                moods.map((m) => ({ term: m })),
                mood,
                (m) => link({ mood: m }),
              )}
              clear={link({ mood: undefined })}
            />
            <FilterMenu
              label="Read"
              options={menuOptions(
                LENGTHS.map((l) => ({ term: { slug: l.slug, name: l.name } })),
                length && lengthSlug(length),
                (slug) => link({ length: LENGTHS.find((l) => l.slug === slug)?.value }),
              )}
              clear={link({ length: undefined })}
            />
          </div>
        </div>
      </header>
      {cards.length ? (
        cards
      ) : (
        <p className="py-24 text-center font-display text-[28px] italic text-muted">
          Nothing for this choice today. Try another.
        </p>
      )}
      <div className="flex flex-col items-center gap-3.5 border-t border-line pt-6 text-center">
        <p className="font-display text-[28px] italic">That&rsquo;s today&rsquo;s salon.</p>
        <p className="text-[15px] text-muted">
          Want your own?{" "}
          <AccountButton title="Join pagesiq?" className="font-semibold text-accent">
            Join free
          </AccountButton>{" "}
          and start a gallery.
        </p>
        <Link
          href="/books"
          className="inline-flex h-11 items-center rounded-full border border-ink px-5 text-sm font-medium"
        >
          Find a book to read
        </Link>
      </div>
    </>
  );
}

/** What the page shows while today's salon loads. */
export function SalonFallback() {
  return (
    <header className="flex flex-col gap-3.5" aria-busy="true">
      <p className="h-4 w-48 rounded bg-well" />
      <h1 className="font-display text-[clamp(48px,6vw,72px)] leading-none font-medium">
        Today&rsquo;s salon
      </h1>
      <p className="h-5 w-96 max-w-full rounded bg-well" />
    </header>
  );
}
