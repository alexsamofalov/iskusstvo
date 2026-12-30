import Link from "next/link";
import { Logo } from "@/components/logo";

/** Opens every book in place of its publisher's front matter: whose library this is. */
export function BookMark() {
  return (
    <Link
      href="/"
      className="mx-auto mb-16 flex w-fit flex-col items-center gap-3 font-display text-xl text-[var(--r-muted)] no-underline"
    >
      <span className="scale-150">
        <Logo />
      </span>
      pagesiq.com
    </Link>
  );
}
