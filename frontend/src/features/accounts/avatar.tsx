/** Up to two initials of a name, for a picture-less avatar. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0]!, words.at(-1)!] : words.slice(0, 1);
  return letters.map((w) => [...w][0]!.toUpperCase()).join("") || "?";
}

/** The user's picture, or their initials on a tinted disc. */
export function Avatar({
  name,
  src,
  size = 36,
}: {
  name: string;
  src: string | null | undefined;
  size?: number;
}) {
  return src ? (
    // A 512 px AVIF from storage: next/image would only copy it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className="shrink-0 rounded-full object-cover"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-avatar font-semibold text-ink"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials(name)}
    </span>
  );
}
