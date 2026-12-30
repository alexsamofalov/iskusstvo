"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Picks a mood by changing the page's `mood` search parameter. */
export function MoodSelect({
  moods,
  value,
}: {
  moods: { slug: string; name: string }[];
  value: string | undefined;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <label className="flex items-center gap-2.5 text-sm text-muted">
      Mood
      <select
        value={value ?? ""}
        onChange={(e) => {
          const next = new URLSearchParams(params);
          if (e.target.value) next.set("mood", e.target.value);
          else next.delete("mood");
          router.push(`${path}${next.size ? `?${next}` : ""}`, { scroll: false });
        }}
        className="h-10 rounded-full border border-line-strong bg-surface px-3 text-sm font-medium text-ink"
      >
        <option value="">Any</option>
        {moods.map((m) => (
          <option key={m.slug} value={m.slug}>
            {m.name}
          </option>
        ))}
      </select>
    </label>
  );
}
