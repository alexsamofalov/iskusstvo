"use client";

import { useSyncExternalStore } from "react";
import { THEME_KEY, type Theme } from "@/lib/theme";
import { MoonIcon, SunIcon } from "./icons";

function readTheme(): Theme {
  return document.documentElement.dataset.theme === "night" ? "night" : "day";
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** Day and night for the whole site, remembered in this browser. */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "day" as Theme);
  const next: Theme = theme === "night" ? "day" : "night";
  const label = `Switch to ${next} mode`;
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={() => {
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem(THEME_KEY, next);
        } catch {
          // Private mode: the choice lasts for this page.
        }
      }}
      className="inline-flex size-11 items-center justify-center rounded-full border border-line"
    >
      {theme === "night" ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}
