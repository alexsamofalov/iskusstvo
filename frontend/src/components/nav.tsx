import Link from "next/link";
import { AccountButton } from "./accounts";
import { Logo } from "./logo";
import { NavLinks } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";

export function Nav() {
  return (
    <header className="w-full border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-8">
        <Link href="/" aria-label="pagesiq — home" className="inline-flex items-center gap-2.5">
          <Logo />
          <span className="text-[22px] font-semibold tracking-[-0.03em]">pagesiq</span>
        </Link>
        <NavLinks />
        <span className="ml-auto sm:ml-0">
          <ThemeToggle />
        </span>
        <AccountButton
          title="Sign in to pagesiq?"
          className="hidden h-11 items-center px-3.5 text-sm font-medium sm:inline-flex"
        >
          Sign in
        </AccountButton>
        <AccountButton
          title="Join pagesiq?"
          className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-sm font-medium text-surface"
        >
          Join free
        </AccountButton>
      </div>
    </header>
  );
}
