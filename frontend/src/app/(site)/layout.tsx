import { Suspense } from "react";
import { Nav } from "@/components/nav";
import { getAccount } from "@/features/accounts/account.data";
import { AccountSlot, GuestLinks } from "@/features/accounts/account-slot";

/** The site's pages, under its navigation. The reader has its own toolbar instead. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <Nav
        signedIn={getAccount().then(Boolean)}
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
