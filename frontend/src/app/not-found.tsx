import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-[720px] flex-col items-center gap-5 px-8 py-32 text-center">
      <h1 className="font-display text-6xl font-medium">Not in the collection</h1>
      <p className="text-[17px] text-muted">There&rsquo;s nothing at this address.</p>
      <Link
        href="/"
        className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-sm font-medium text-surface"
      >
        Back to today&rsquo;s salon
      </Link>
    </main>
  );
}
