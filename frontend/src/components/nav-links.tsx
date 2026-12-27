"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const LINKS = [
  { href: "/", label: "Discover", match: (p: string) => p === "/" },
  { href: "/paintings", label: "Gallery", match: (p: string) => p.startsWith("/paintings") },
  { href: "/music", label: "Music", match: (p: string) => p.startsWith("/music") },
  {
    href: "/library",
    label: "Library",
    match: (p: string) => ["/library", "/poems", "/read"].some((s) => p.startsWith(s)),
  },
];

/** The main links; the current page's is marked once the URL is known. */
export function NavLinks() {
  return (
    <Suspense fallback={<Links path={null} />}>
      <CurrentLinks />
    </Suspense>
  );
}

function CurrentLinks() {
  return <Links path={usePathname()} />;
}

function Links({ path }: { path: string | null }) {
  return (
    <nav aria-label="Main" className="order-last flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto sm:flex-auto">
      {LINKS.map(({ href, label, match }) => {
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
