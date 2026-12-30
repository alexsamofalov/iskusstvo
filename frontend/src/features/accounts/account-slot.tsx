import Link from "next/link";
import { getAccount } from "./account.data";
import { AccountMenu } from "./account-menu";

/** The nav's end: Sign in and Join free for a guest, the avatar and its menu once signed in. */
export async function AccountSlot() {
  const account = await getAccount();
  if (account)
    return <AccountMenu name={account.name} email={account.email} avatar={account.avatar} />;
  return <GuestLinks />;
}

export function GuestLinks() {
  return (
    <>
      <Link
        href="/sign-in"
        className="hidden h-11 items-center px-3.5 text-sm font-medium sm:inline-flex"
      >
        Sign in
      </Link>
      <Link
        href="/sign-up"
        className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-sm font-medium text-surface"
      >
        Join free
      </Link>
    </>
  );
}
