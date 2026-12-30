import Link from "next/link";
import { getAccount } from "@/features/accounts/account.data";

/** The guest banner over the salon; someone signed in doesn't see it. */
export async function Welcome() {
  return (await getAccount()) ? null : <WelcomeBanner />;
}

/** The banner itself: also what shows while the session is read, as most visitors are guests. */
export function WelcomeBanner() {
  return (
    <section
      aria-label="Welcome"
      className="-mb-10 flex flex-wrap items-center justify-between gap-6 rounded-md bg-ink px-6 py-7 sm:px-9 sm:py-8 text-surface"
    >
      <div className="min-w-0 flex-[1_1_460px]">
        <p className="font-display text-[34px] leading-[1.15] italic">
          A quiet place for paintings, music and words.
        </p>
        <p className="mt-2 text-[15px] leading-relaxed opacity-75">
          Browse everything freely. Join to like and save works, and soon to build your own
          public or private galleries.
        </p>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Link
          href="/sign-up"
          className="inline-flex h-12 items-center rounded-full bg-surface px-6 text-[15px] font-semibold text-ink"
        >
          Join free
        </Link>
        <Link
          href="/sign-in"
          className="inline-flex h-12 items-center rounded-full border border-muted px-[22px] text-[15px] font-medium"
        >
          Sign in
        </Link>
      </div>
    </section>
  );
}
