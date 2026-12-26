import Link from "next/link";
import { AccountButton } from "./accounts";
import { Logo } from "./logo";
import { NavLinks } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";

export function Nav() {
  return (
    <header className="w-full border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-5 gap-y-3 px-8 py-3">
        <Link href="/" aria-label="pagesiq — home" className="inline-flex items-center gap-2.5">
          <Logo />
          <span className="text-[22px] font-semibold tracking-[-0.03em]">pagesiq</span>
        </Link>
        <NavLinks />
        <ThemeToggle />
        <AccountButton
          title="Sign in to pagesiq?"
          className="inline-flex h-11 items-center px-3.5 text-sm font-medium"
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
