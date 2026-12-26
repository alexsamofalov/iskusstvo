"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

/**
 * Likes, comments, saves and galleries need an account, and accounts aren't built yet. Every
 * control that needs one asks here, and a dialog in the design's guest style says so.
 */
const AccountsContext = createContext<(title: string) => void>(() => {});

export function useAskForAccount() {
  return useContext(AccountsContext);
}

export function AccountsProvider({ children }: { children: ReactNode }) {
  const [title, setTitle] = useState<string | null>(null);
  const ask = useCallback((t: string) => setTitle(t), []);
  return (
    <AccountsContext.Provider value={ask}>
      {children}
      {title && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6"
          onClick={() => setTitle(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="accounts-title"
            className="flex w-full max-w-[420px] flex-col gap-3.5 rounded-xl bg-surface px-8 pt-9 pb-6 text-center shadow-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="accounts-title" className="font-display text-[34px] leading-tight font-medium">
              {title}
            </h2>
            <p className="mb-2 text-[15px] leading-relaxed text-muted">
              Accounts are coming soon. Then you&rsquo;ll be able to like, comment, save works and
              build your own galleries. Until then, everything here is free to browse.
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => setTitle(null)}
              className="h-12 rounded-full bg-ink text-[15px] font-semibold text-surface"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </AccountsContext.Provider>
  );
}

/** A link-looking control that asks for an account. */
export function AccountButton({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: ReactNode;
}) {
  const ask = useAskForAccount();
  return (
    <button type="button" className={className} onClick={() => ask(title)}>
      {children}
    </button>
  );
}
