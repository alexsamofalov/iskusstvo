"use client";

import { useSyncExternalStore } from "react";

const supported = () => typeof document !== "undefined" && document.fullscreenEnabled;

/**
 * Shows an element (the first `selector` matches) on the whole screen, the browser's way: a
 * picture fills it, on black. Nothing where the browser can't (an iPhone).
 */
export function FullscreenButton({
  selector,
  label,
  className,
}: {
  selector: string;
  label: string;
  className?: string;
}) {
  const can = useSyncExternalStore(
    () => () => {},
    supported,
    () => false,
  );
  if (!can) return null;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={className}
      onClick={() => void document.querySelector(selector)?.requestFullscreen?.()}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
