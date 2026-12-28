import Link from "next/link";
import { Picture } from "@/components/picture";
import { formatMinutes, timeAgo } from "@/lib/format";
import { getReading, type ReadingEntry } from "./reading.data";

/** A book on the shelf: its cover, how far through, and what's left (or when it was finished). */
function ReadingCard({ entry }: { entry: ReadingEntry }) {
  const percent = Math.round(entry.progress * 100);
  const note = entry.finishedAt
    ? `Finished ${timeAgo(entry.finishedAt)}`
    : entry.minutesLeft != null
      ? `${percent}% · ${formatMinutes(entry.minutesLeft)} left`
      : `${percent}%`;
  return (
    <li>
      <Link href={`/read/${entry.slug}`} className="group flex flex-col gap-3">
        {entry.cover ? (
          <Picture image={entry.cover} alt="" fit="cover" className="aspect-[2/3] rounded-sm shadow-book" />
        ) : (
          <div className="flex aspect-[2/3] flex-col justify-between rounded-sm border border-line bg-surface p-4 shadow-book">
            <span className="font-display text-[20px] leading-[1.15] font-medium italic">{entry.title}</span>
            {entry.author && <span className="text-xs text-muted">{entry.author}</span>}
          </div>
        )}
        <div>
          <p className="font-display text-[19px] leading-tight font-medium group-hover:underline">{entry.title}</p>
          {entry.author && <p className="mt-0.5 text-[13px] text-muted">{entry.author}</p>}
        </div>
        {!entry.finishedAt && (
          <div
            className="h-[3px] overflow-hidden rounded-full bg-line"
            role="progressbar"
            aria-label={`${entry.title}: read`}
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
          </div>
        )}
        <p className="-mt-1 text-[13px] text-muted">{note}</p>
      </Link>
    </li>
  );
}

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-6 gap-y-10";

/**
 * "Continue reading" on the library: the books a signed-in reader has open, last read first.
 * Nothing for a guest, or before the first book. Reads the visitor: behind `<Suspense>`.
 */
export async function ContinueReading() {
  const reading = await getReading("READING", 6);
  if (!reading?.length) return null;
  return (
    <section aria-labelledby="continue" className="flex flex-col gap-6">
      <h2 id="continue" className="border-t border-ink pt-3.5 font-display text-[34px] font-medium">
        Continue reading
      </h2>
      <ul className={GRID}>
        {reading.map((entry) => (
          <ReadingCard key={entry.bookId} entry={entry} />
        ))}
      </ul>
    </section>
  );
}

/** Your reading: the books you have open, and the ones you finished. */
export async function YourReading() {
  const [reading, finished] = await Promise.all([getReading("READING", 48), getReading("FINISHED", 48)]);
  if (!reading || !finished) return null;
  if (!reading.length && !finished.length)
    return (
      <div className="mt-8 rounded-lg border border-dashed border-line-strong px-8 py-16 text-center">
        <p className="font-display text-[28px] font-medium">No books yet</p>
        <p className="mx-auto mt-3 max-w-[440px] text-[15px] leading-relaxed text-muted">
          Open a novel in the library: your place is kept here, on every device you sign in on.
        </p>
        <Link
          href="/library"
          className="mt-6 inline-flex h-11 items-center rounded-full bg-ink px-6 text-sm font-medium text-surface"
        >
          Go to the library
        </Link>
      </div>
    );
  return (
    <div className="flex flex-col gap-14 pt-8">
      {reading.length > 0 && (
        <section aria-labelledby="reading-now" className="flex flex-col gap-6">
          <h2 id="reading-now" className="font-display text-[28px] font-medium">
            Reading <span className="text-lg text-subtle">{reading.length}</span>
          </h2>
          <ul className={GRID}>
            {reading.map((entry) => (
              <ReadingCard key={entry.bookId} entry={entry} />
            ))}
          </ul>
        </section>
      )}
      {finished.length > 0 && (
        <section aria-labelledby="reading-done" className="flex flex-col gap-6">
          <h2 id="reading-done" className="font-display text-[28px] font-medium">
            Finished <span className="text-lg text-subtle">{finished.length}</span>
          </h2>
          <ul className={GRID}>
            {finished.map((entry) => (
              <ReadingCard key={entry.bookId} entry={entry} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
