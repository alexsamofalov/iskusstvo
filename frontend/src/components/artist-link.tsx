import Link from "next/link";

/** An artist's name, linking to their page. */
export function ArtistLink({
  artist,
  className = "",
}: {
  artist: { slug: string; name: string } | undefined;
  className?: string;
}) {
  if (!artist) return null;
  return (
    <Link href={`/artists/${artist.slug}`} className={`underline-offset-4 hover:underline ${className}`}>
      {artist.name}
    </Link>
  );
}

/** "Claude Monet · 1906 · Oil on canvas", the artist's name a link. */
export function ArtistByline({
  artist,
  rest,
}: {
  artist: { slug: string; name: string } | undefined;
  rest: (string | null | undefined | false)[];
}) {
  const tail = rest.filter(Boolean).join(" · ");
  return (
    <>
      <ArtistLink artist={artist} />
      {artist && tail && " · "}
      {tail}
    </>
  );
}
