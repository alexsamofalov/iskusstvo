/** An image as the API gives it: sized variants, a dominant colour and its ratio. */
export interface PictureImage {
  dominantColor?: string | null;
  ratio?: number | null;
  urls: {
    desktopThumb?: string | null;
    image?: string | null;
  };
}

/**
 * A picture that holds its shape before it loads: the image's own ratio (or `fallbackRatio`),
 * filled with its dominant colour.
 */
export function Picture({
  image,
  alt,
  large = false,
  fallbackRatio = 4 / 5,
  fit = "contain",
  className = "",
  label,
  priority = false,
}: {
  image: PictureImage | null | undefined;
  alt: string;
  /** The full image rather than the thumbnail. */
  large?: boolean;
  fallbackRatio?: number;
  fit?: "contain" | "cover";
  className?: string;
  /** Shown in an empty slot when there's no image. */
  label?: string;
  /** The page's main picture: fetched at once, first, rather than when scrolled to. */
  priority?: boolean;
}) {
  const src = large
    ? (image?.urls.image ?? image?.urls.desktopThumb)
    : (image?.urls.desktopThumb ?? image?.urls.image);
  return (
    <div
      className={`relative w-full overflow-hidden bg-placeholder ${className}`}
      style={{
        aspectRatio: fit === "contain" ? (image?.ratio ?? fallbackRatio) : undefined,
        backgroundColor: image?.dominantColor ?? undefined,
      }}
    >
      {src ? (
        // The API serves sized AVIF variants already: no optimiser in between.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          decoding="async"
          className={`absolute inset-0 h-full w-full ${fit === "cover" ? "object-cover" : "object-contain"}`}
        />
      ) : (
        label && <span className="absolute bottom-3 left-3 text-xs text-subtle">{label}</span>
      )}
    </div>
  );
}

/** A picture in a white mount with a gallery shadow. */
export function FramedPicture({
  image,
  alt,
  padding = 18,
  large,
}: {
  image: PictureImage | null | undefined;
  alt: string;
  padding?: number;
  large?: boolean;
}) {
  return (
    <div className="w-full bg-white shadow-frame" style={{ padding }}>
      <Picture image={image} alt={alt} large={large} label="Painting" />
    </div>
  );
}
