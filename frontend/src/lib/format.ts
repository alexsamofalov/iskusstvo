/** "1665", "c. 1660", "1830–1832". */
export function formatYears(
  year: { from: number; to: number; circa: boolean } | null | undefined,
): string | undefined {
  if (!year) return undefined;
  const span = year.from === year.to ? `${year.from}` : `${year.from}–${year.to}`;
  return year.circa ? `c. ${span}` : span;
}

/** "4:33" from milliseconds; "1:02:05" past an hour. */
export function formatDuration(ms: number | null | undefined): string | undefined {
  if (ms == null || ms < 0) return undefined;
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** The parts that exist, joined by a middle dot: "Claude Monet · 1906 · Oil on canvas". */
export function byline(...parts: (string | null | undefined | false)[]): string {
  return parts.filter(Boolean).join(" · ");
}

/** "Wednesday, 23 December" for a YYYY-MM-DD day, read as that calendar day. */
export function formatDay(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) =>
    date.toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
  return `${part({ weekday: "long" })}, ${part({ day: "numeric", month: "long" })}`;
}

/** "1840–1926", "born 1951", "died 1606", or nothing. */
export function lifeYears(birth?: number | null, death?: number | null): string | undefined {
  if (birth && death) return `${birth}–${death}`;
  if (birth) return `born ${birth}`;
  if (death) return `died ${death}`;
  return undefined;
}

const AGO: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 86_400],
  ["month", 30 * 86_400],
  ["week", 7 * 86_400],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

/** "just now", "5 minutes ago", "yesterday", "2 days ago", "last year"… */
export function timeAgo(at: string | Date, now: Date = new Date()): string {
  const seconds = Math.max(0, (now.getTime() - new Date(at).getTime()) / 1000);
  const words = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [unit, size] of AGO)
    if (seconds >= size) return words.format(-Math.floor(seconds / size), unit);
  return "just now";
}

/** "45 min", "2 h", "2 h 5 min": a reading time. */
export function formatMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}
