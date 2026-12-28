"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use } from "react";

const LINKS = [
  { href: "/", label: "Discover", match: (p: string) => p === "/" },
  { href: "/paintings", label: "Gallery", match: (p: string) => p.startsWith("/paintings") },
  { href: "/music", label: "Music", match: (p: string) => p.startsWith("/music") },
  {
    href: "/books",
    label: "Books",
    match: (p: string) => ["/books", "/read"].some((s) => p.startsWith(s)),
  },
  { href: "/poems", label: "Poetry", match: (p: string) => p.startsWith("/poems") },
];

/** A signed-in member's own things: favorites, likes, galleries, playlists, books. */
const YOURS = { href: "/you", label: "Yours", match: (p: string) => p.startsWith("/you") };

/**
 * The main links, and "Yours" once the visitor is known to be signed in; the current page's is
 * marked once the URL is known.
 */
export function NavLinks({ signedIn }: { signedIn: Promise<boolean> }) {
  return (
    <Suspense fallback={<Links path={null} member={false} />}>
      <CurrentLinks signedIn={signedIn} />
    </Suspense>
  );
}

function CurrentLinks({ signedIn }: { signedIn: Promise<boolean> }) {
  return <Links path={usePathname()} member={use(signedIn)} />;
}

function Links({ path, member }: { path: string | null; member: boolean }) {
  return (
    <nav aria-label="Main" className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto sm:flex-auto">
      {(member ? [...LINKS, YOURS] : LINKS).map(({ href, label, match }) => {
        const on = path !== null && match(path);
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className={`flex-none rounded-full px-4 py-3 text-sm font-medium ${on ? "bg-chip text-ink" : "text-muted"}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
