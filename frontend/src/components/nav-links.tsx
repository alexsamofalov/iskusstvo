"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Discover", match: (p: string) => p === "/" || p.startsWith("/paintings") },
  { href: "/music", label: "Music", match: (p: string) => p.startsWith("/music") },
  {
    href: "/library",
    label: "Library",
    match: (p: string) => ["/library", "/poems", "/read"].some((s) => p.startsWith(s)),
  },
];

export function NavLinks() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-auto flex-wrap gap-1">
      {LINKS.map(({ href, label, match }) => {
        const on = match(path);
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className={`rounded-full px-4 py-3 text-sm font-medium ${on ? "bg-chip text-ink" : "text-muted"}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
