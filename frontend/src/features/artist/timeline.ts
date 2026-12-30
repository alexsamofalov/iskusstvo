export interface Dated {
  year?: { from: number; to: number; circa: boolean } | null;
}

export interface YearGroup<T> {
  /** The year the works were begun; null for the undated. */
  year: number | null;
  works: T[];
}

/**
 * Works grouped by the year they were begun, latest year first, the undated at the end. Within
 * a year, the one finished last comes first; ties keep their order.
 */
export function timeline<T extends Dated>(works: T[]): YearGroup<T>[] {
  const groups = new Map<number | null, T[]>();
  for (const work of works) {
    const year = work.year?.from ?? null;
    groups.set(year, [...(groups.get(year) ?? []), work]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : b - a))
    .map(([year, list]) => ({
      year,
      works: list
        .map((w, i) => [w, i] as const)
        .sort(([a, i], [b, j]) => (b.year?.to ?? 0) - (a.year?.to ?? 0) || i - j)
        .map(([w]) => w),
    }));
}
