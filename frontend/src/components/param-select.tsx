"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * A choice kept in the page's address: picking an option sets the search parameter `param` (the
 * first, "Any", clears it) and keeps the others.
 */
export function ParamSelect({
  label,
  param,
  options,
  value,
}: {
  label: string;
  param: string;
  options: { value: string; name: string }[];
  value: string | undefined;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <label className="flex items-center gap-2.5 text-sm text-muted">
      {label}
      <select
        value={value ?? ""}
        onChange={(e) => {
          const next = new URLSearchParams(params);
          if (e.target.value) next.set(param, e.target.value);
          else next.delete(param);
          router.push(`${path}${next.size ? `?${next}` : ""}`, { scroll: false });
        }}
        className="h-10 rounded-full border border-line-strong bg-surface px-3 text-sm font-medium text-ink"
      >
        <option value="">Any</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}
