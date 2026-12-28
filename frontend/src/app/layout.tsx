import type { Metadata } from "next";
import { AccountsProvider } from "@/components/accounts";
import { WorkStateProvider } from "@/components/work-state";
import { getAccount } from "@/features/accounts/account.data";
import { CollectionsDialogProvider } from "@/features/collections/collections-dialog";
import { PlayerProvider } from "@/features/player/player";
import { fontVariables } from "@/lib/fonts";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "pagesiq", template: "%s · pagesiq" },
  description: "A quiet place for paintings, music and words.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  // Not awaited: only the "needs an account" dialog reads it, behind its own Suspense.
  const account = getAccount();
  const signedIn = account.then(Boolean);
  const viewer = account.then((a) => a?.id ?? null);
  return (
    // data-theme is set before paint by THEME_SCRIPT, so the server's markup differs on purpose.
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-page font-sans text-ink antialiased">
        <AccountsProvider signedIn={signedIn}>
          <WorkStateProvider viewer={viewer}>
            <CollectionsDialogProvider signedIn={signedIn}>
              <PlayerProvider>{children}</PlayerProvider>
            </CollectionsDialogProvider>
          </WorkStateProvider>
        </AccountsProvider>
      </body>
    </html>
  );
}
