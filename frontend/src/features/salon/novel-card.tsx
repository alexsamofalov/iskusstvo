import Link from "next/link";
import { AccountButton } from "@/components/accounts";
import { BookmarkIcon, HeartIcon } from "@/components/icons";
import { SectionHeader } from "@/components/section-header";
import type { SalonQuery } from "@/gql/graphql";
import { byline, formatYears } from "@/lib/format";
import { excerpt } from "@/lib/text";

type Novel = NonNullable<SalonQuery["salon"]["novel"]>;

/** The first English book of a novel that has an epub to read. */
export function readableBook(novel: Novel): string | undefined {
  return novel.books.find(
    (b) => b.book.file?.format === "EPUB" && b.book.file.status === "READY",
  )?.book.slug;
}

export function NovelCard({ number, novel }: { number: number; novel: Novel }) {
  const book = readableBook(novel);
  const about = excerpt(novel.description, 2) ?? "";
  const action = "inline-flex min-h-11 items-center gap-2 px-3 text-sm font-medium";
  return (
    <article aria-label="From a novel" className="flex flex-col gap-5">
      <SectionHeader number={number} label="A novel" note="pagesiq curators" />
      <div className="flex flex-wrap rounded border border-line bg-surface shadow-book">
        <div className="flex-[1_1_420px] border-r border-line px-14 pt-14 pb-12 shadow-[inset_-18px_0_24px_-20px_rgb(var(--shadow-ink)/0.18)]">
          <div className="mb-7 text-center text-xs tracking-[0.12em] text-subtle uppercase">
            The book
          </div>
          <p className="font-display text-[25px] leading-[1.55]">
            <span className="float-left mt-2 mr-2.5 text-[84px] leading-[0.8] font-semibold">
              {about.charAt(0)}
            </span>
            {about.slice(1)}
          </p>
        </div>
        <div className="flex flex-[1_1_380px] flex-col justify-center gap-[18px] p-14 shadow-[inset_18px_0_24px_-20px_rgb(var(--shadow-ink)/0.18)]">
          <h2 className="font-display text-[46px] leading-[1.05] font-medium italic">{novel.title}</h2>
          <p className="text-[15px] text-muted">
            {byline(novel.artists[0]?.name, formatYears(novel.year))}
          </p>
          <div className="flex flex-wrap items-center gap-1">
            {book && (
              <Link
                href={`/read/${book}`}
                className="mr-2 inline-flex h-12 items-center rounded-full bg-ink px-[22px] text-sm font-medium text-surface"
              >
                Start reading
              </Link>
            )}
            <AccountButton title="Like this novel?" className={action}>
              <HeartIcon />
              Like
            </AccountButton>
            <AccountButton title="Save this novel?" className={action}>
              <BookmarkIcon />
              Save
            </AccountButton>
          </div>
        </div>
      </div>
    </article>
  );
}
