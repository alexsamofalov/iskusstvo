import { Suspense } from "react";
import { Nav } from "@/components/nav";
import { AccountSlot, GuestLinks } from "@/features/accounts/account-slot";

/** The site's pages, under its navigation. The reader has its own toolbar instead. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <Nav
        account={
          <Suspense fallback={<GuestLinks />}>
            <AccountSlot />
          </Suspense>
        }
      />
      {children}
    </>
  );
}
