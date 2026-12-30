import Link from "next/link";
import { ArtistByline } from "@/components/artist-link";
import { SectionHeader } from "@/components/section-header";
import { WorkActions } from "@/components/work-actions";
import type { SalonPoemFragment } from "@/gql/graphql";
import { byline, formatYears } from "@/lib/format";
import { poemOpening, poemText } from "@/lib/text";

export function PoemCard({ number, poem }: { number: number; poem: SalonPoemFragment }) {
  const path = `/poems/${poem.slug}`;
  const lines = poemOpening(poemText(poem.texts), 4);
  return (
    <article aria-label="Poem of the day" className="flex flex-col gap-5">
      <SectionHeader number={number} label="Poem of the day" note="pagesiq curators" />
      <div className="flex flex-col items-center gap-7 px-6 py-[72px] text-center">
        <p className="font-display text-[clamp(32px,4vw,52px)] leading-[1.25] font-medium italic">
          {lines.map((line, i) => (
            <span key={i} className="block">
              {line}
            </span>
          ))}
        </p>
        <p className="text-sm tracking-[0.1em] text-subtle uppercase">
          {poem.artists[0] ? (
            <ArtistByline artist={poem.artists[0]} rest={[formatYears(poem.year)]} />
          ) : (
            byline(formatYears(poem.year)) || poem.title
          )}
        </p>
        <div className="flex flex-wrap justify-center gap-1">
          <WorkActions
            title={poem.title}
            path={path}
            noun="poem"
            work={{ kind: "POEM", id: poem.id }}
            save={false}
          />
          <Link
            href={path}
            className="inline-flex min-h-11 items-center rounded-full border border-ink px-[18px] text-sm font-medium"
          >
            Read the whole poem
          </Link>
        </div>
      </div>
    </article>
  );
}
