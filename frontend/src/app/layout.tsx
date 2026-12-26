import type { Metadata } from "next";
import { AccountsProvider } from "@/components/accounts";
import { Nav } from "@/components/nav";
import { PlayerProvider } from "@/features/player/player";
import { fontVariables } from "@/lib/fonts";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "pagesiq", template: "%s · pagesiq" },
  description: "A quiet place for paintings, music and words.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-theme is set before paint by THEME_SCRIPT, so the server's markup differs on purpose.
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-page font-sans text-ink antialiased">
        <AccountsProvider>
          <PlayerProvider>
            <Nav />
            {children}
          </PlayerProvider>
        </AccountsProvider>
      </body>
    </html>
  );
}
