import Link from "next/link";
import { FramedPicture } from "@/components/picture";
import { SectionHeader } from "@/components/section-header";
import { WorkActions } from "@/components/work-actions";
import type { SalonPaintingFragment } from "@/gql/graphql";
import { byline, formatYears } from "@/lib/format";

export function DialogueCard({
  number,
  paintings,
  mood,
}: {
  number: number;
  paintings: SalonPaintingFragment[];
  mood: string | undefined;
}) {
  const [a, b] = paintings;
  if (!a || !b) return null;
  return (
    <article aria-label="Two paintings in dialogue" className="flex flex-col gap-5">
      <SectionHeader number={number} label="In dialogue · two paintings" note="pagesiq curators" />
      <div className="flex flex-wrap items-end justify-center gap-10 rounded bg-well px-6 pt-8 pb-8 sm:gap-14 sm:px-12 sm:pt-14 sm:pb-10">
        {paintings.map((p) => (
          <Link
            key={p.slug}
            href={`/paintings/${p.slug}`}
            className="flex max-w-[460px] min-w-0 flex-[1_1_260px] flex-col gap-4"
          >
            <FramedPicture image={p.image} alt={p.name} padding={16} />
            <div>
              <div className="font-display text-2xl font-semibold">{p.name}</div>
              <div className="text-[13px] text-muted">
                {byline(p.artists[0]?.name, formatYears(p.year))}
              </div>
            </div>
          </Link>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-[1_1_420px] font-display text-2xl text-ink-soft italic">
          {mood
            ? `Two ${mood.toLowerCase()} paintings, ${a.artists[0]?.name ?? "one painter"} and ${b.artists[0]?.name ?? "another"}, hung side by side.`
            : "Two paintings, hung side by side."}
        </p>
        <WorkActions title={`${a.name} and ${b.name}`} path="/" noun="pair" comment={false} />
      </div>
    </article>
  );
}
