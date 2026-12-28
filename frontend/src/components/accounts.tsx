"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  Suspense,
  use,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";

/**
 * Likes, saves and galleries need an account. Every control that needs one asks here: a guest
 * is asked to sign in or join, and someone signed in is told the feature is coming soon
 * (nothing asks that of a member today).
 */
const AccountsContext = createContext<(title: string) => void>(() => {});

export function useAskForAccount() {
  return useContext(AccountsContext);
}

export function AccountsProvider({
  signedIn,
  children,
}: {
  /** Whether a visitor is signed in: read only when the dialog opens. */
  signedIn: Promise<boolean>;
  children: ReactNode;
}) {
  const [title, setTitle] = useState<string | null>(null);
  const ask = useCallback((t: string) => setTitle(t), []);
  const close = () => setTitle(null);
  return (
    <AccountsContext.Provider value={ask}>
      {children}
      {title && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6"
          onClick={close}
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
            <Suspense fallback={<div className="h-28" aria-busy="true" />}>
              <DialogBody signedIn={signedIn} onClose={close} />
            </Suspense>
          </div>
        </div>
      )}
    </AccountsContext.Provider>
  );
}

function DialogBody({ signedIn, onClose }: { signedIn: Promise<boolean>; onClose: () => void }) {
  const pathname = usePathname();
  const next = pathname && pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
  if (use(signedIn))
    return (
      <>
        <p className="mb-2 text-[15px] leading-relaxed text-muted">
          Likes, saves and your own galleries are coming soon. Until then, everything here is
          yours to browse.
        </p>
        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="h-12 rounded-full bg-ink text-[15px] font-semibold text-surface"
        >
          Got it
        </button>
      </>
    );
  return (
    <>
      <p className="mb-2 text-[15px] leading-relaxed text-muted">
        With a free account you&rsquo;ll like and save works and build your own galleries.
      </p>
      <Link
        href={`/sign-up${next}`}
        autoFocus
        className="flex h-12 items-center justify-center rounded-full bg-ink text-[15px] font-semibold text-surface"
      >
        Create a free account
      </Link>
      <Link
        href={`/sign-in${next}`}
        className="flex h-12 items-center justify-center rounded-full border border-line-strong text-[15px] font-medium"
      >
        Sign in
      </Link>
      <button type="button" onClick={onClose} className="h-10 text-sm text-muted">
        Not now
      </button>
    </>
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
