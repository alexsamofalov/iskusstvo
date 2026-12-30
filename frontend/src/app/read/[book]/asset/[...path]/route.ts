import { getImage } from "@/features/reader/reader.data";

/** A picture from inside a book's epub. */
export async function GET(_req: Request, ctx: RouteContext<"/read/[book]/asset/[...path]">) {
  const { book, path } = await ctx.params;
  const image = await getImage(book, path.map(decodeURIComponent).join("/")).catch(() => undefined);
  if (!image) return new Response("Not found", { status: 404 });
  return new Response(image.bytes as BodyInit, {
    headers: {
      "content-type": image.type,
      // A book's file never changes under its address.
      "cache-control": "public, max-age=31536000, immutable",
      // An SVG from a book is shown, never run.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
