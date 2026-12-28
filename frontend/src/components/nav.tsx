import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./logo";
import { NavLinks } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";

/**
 * The site's navigation. `account` fills its end: the app's sign-in links or avatar menu;
 * `signedIn` adds "Yours" to the links.
 */
export function Nav({ account, signedIn }: { account: ReactNode; signedIn: Promise<boolean> }) {
  return (
    <header className="w-full border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-8">
        <Link href="/" aria-label="pagesiq — home" className="inline-flex items-center gap-2.5">
          <Logo />
          <span className="text-[22px] font-semibold tracking-[-0.03em]">pagesiq</span>
        </Link>
        <NavLinks signedIn={signedIn} />
        <span className="ml-auto sm:ml-0">
          <ThemeToggle />
        </span>
        {account}
      </div>
    </header>
  );
}
