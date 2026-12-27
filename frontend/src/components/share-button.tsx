"use client";

import { useState, type ReactNode } from "react";
import { ShareIcon } from "./icons";

/** Shares a page with the system sheet, or copies its link where there is none. */
export function ShareButton({
  title,
  path,
  className,
  children,
}: {
  title: string;
  /** The page to share, e.g. "/paintings/the-loge". */
  path: string;
  className?: string;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = new URL(path, window.location.origin).toString();
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
      } catch {
        // Closed the sheet: nothing to do.
      }
      return;
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <button type="button" onClick={share} className={className}>
      {children ?? <ShareIcon />}
      <span aria-live="polite">{copied ? "Link copied" : "Share"}</span>
    </button>
  );
}
