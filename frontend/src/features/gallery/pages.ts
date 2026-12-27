/**
 * The page numbers to show around the current one: the first, the last, and two on each side,
 * with null where pages are left out. pages(6, 20) → [1, null, 4, 5, 6, 7, 8, null, 20].
 */
export function pageWindow(current: number, last: number): (number | null)[] {
  const shown = new Set([1, last]);
  for (let p = current - 2; p <= current + 2; p++) if (p >= 1 && p <= last) shown.add(p);
  const sorted = [...shown].sort((a, b) => a - b);
  return sorted.flatMap((p, i) => (i > 0 && p - sorted[i - 1]! > 1 ? [null, p] : [p]));
}
