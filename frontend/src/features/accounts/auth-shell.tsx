import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { FramedPicture } from "@/components/picture";
import { Logo } from "@/components/logo";
import { getSalon } from "@/features/salon/salon.data";

/** Today's salon painting, in its frame. */
async function TodaysPainting() {
  // At request time, not in the build (which has no API); the salon itself is cached hourly.
  await connection();
  const { salon } = await getSalon(undefined);
  const painting = salon.painting;
  return (
    <figure className="w-full max-w-[360px]">
      <FramedPicture image={painting?.image} alt={painting?.name ?? "A painting"} padding={16} />
      {painting && (
        <figcaption className="mt-4 text-center text-[13px] text-muted">
          <Link href={`/paintings/${painting.slug}`} className="hover:text-ink">
            {painting.name}
          </Link>
          {painting.artists[0] && <> · {painting.artists[0].name}</>}
        </figcaption>
      )}
    </figure>
  );
}

/**
 * The sign-in screens: a painting and a line of Longfellow on the left (not on a phone), the
 * form on the right.
 */
export function AuthShell({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-screen bg-page lg:grid-cols-[1fr_1fr]">
      <aside className="hidden flex-col justify-between bg-well px-14 py-12 lg:flex">
        <Link href="/" aria-label="pagesiq — home" className="inline-flex items-center gap-2.5">
          <Logo />
          <span className="text-[22px] font-semibold tracking-[-0.03em]">pagesiq</span>
        </Link>
        <div className="flex justify-center py-10">
          <Suspense fallback={<FramedPicture image={null} alt="" padding={16} />}>
            <TodaysPainting />
          </Suspense>
        </div>
        <blockquote>
          <p className="font-display text-[30px] leading-tight italic">
            Art is long, and Time is fleeting.
          </p>
          <footer className="mt-2 text-[12px] tracking-[0.14em] text-muted uppercase">
            Henry Wadsworth Longfellow · 1838
          </footer>
        </blockquote>
      </aside>
      <main className="flex flex-col px-6 py-10 sm:px-12 lg:justify-center">
        <Link
          href="/"
          aria-label="pagesiq — home"
          className="mb-10 inline-flex items-center gap-2.5 lg:hidden"
        >
          <Logo />
          <span className="text-[22px] font-semibold tracking-[-0.03em]">pagesiq</span>
        </Link>
        <div className="mx-auto w-full max-w-[400px]">
          <h1 className="font-display text-[44px] leading-[1.05] font-medium sm:text-[52px]">
            {title}
          </h1>
          {lead && <p className="mt-3 text-[15px] text-muted">{lead}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </main>
    </div>
  );
}

/** Sign in / Create account, keeping where to go afterwards. */
export function AuthTabs({ current, next }: { current: "sign-in" | "sign-up"; next: string }) {
  const query = next === "/" ? "" : `?next=${encodeURIComponent(next)}`;
  const tab = (id: "sign-in" | "sign-up", label: string) => (
    <Link
      href={`/${id}${query}`}
      aria-current={current === id ? "page" : undefined}
      className={`flex h-11 flex-1 items-center justify-center rounded-full text-sm font-medium transition-colors ${
        current === id ? "bg-surface shadow-sm" : "text-ink-soft hover:text-ink"
      }`}
    >
      {label}
    </Link>
  );
  return (
    <nav className="flex gap-1 rounded-full bg-chip p-1" aria-label="Account">
      {tab("sign-in", "Sign in")}
      {tab("sign-up", "Create account")}
    </nav>
  );
}

/** "Continue with Google", when the API has Google's credentials. */
export function ProviderButtons({ providers, next }: { providers: string[]; next: string }) {
  if (!providers.includes("google")) return null;
  return (
    <>
      <a
        href={`/auth/oidc/google/login?next=${encodeURIComponent(next)}`}
        className="mt-5 flex h-12 items-center justify-center gap-3 rounded-full border border-line-strong bg-surface text-[15px] font-medium hover:border-ink"
      >
        <GoogleMark />
        Continue with Google
      </a>
      <div className="my-6 flex items-center gap-4 text-[13px] text-muted">
        <span className="h-px flex-1 bg-line" />
        or with email
        <span className="h-px flex-1 bg-line" />
      </div>
    </>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
