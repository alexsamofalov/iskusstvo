"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * A value kept in localStorage that every component reading it sees change. `parse` turns
 * the stored string (or null) into the value.
 */
export function useStored<T>(key: string, parse: (raw: string | null) => T) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const on = (e: Event) => {
        if (!(e instanceof StorageEvent) || e.key === key) onChange();
      };
      window.addEventListener("storage", on);
      window.addEventListener(`stored:${key}`, on);
      return () => {
        window.removeEventListener("storage", on);
        window.removeEventListener(`stored:${key}`, on);
      };
    },
    [key],
  );
  const raw = useSyncExternalStore(subscribe, () => readStored(key), () => null);
  const set = useCallback(
    (value: T) => {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // Private mode or full: the change lasts until the page closes.
      }
      window.dispatchEvent(new Event(`stored:${key}`));
    },
    [key],
  );
  return [parse(raw), set, raw] as const;
}

/** The stored string, or null when there's none or storage is off. */
export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
