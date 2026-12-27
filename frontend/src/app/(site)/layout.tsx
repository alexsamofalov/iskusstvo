import { Nav } from "@/components/nav";

/** The site's pages, under its navigation. The reader has its own toolbar instead. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <Nav />
      {children}
    </>
  );
}
