"use client";

import { useState } from "react";
import { CloseIcon } from "@/components/icons";
import { usePlayer } from "@/features/player/player";
import { quietMusic } from "./quiet-music";
import { FONTS, PAPERS, QUIET_MOODS, type ReaderSettings } from "./settings";

const OPTION =
  "flex items-center justify-center rounded-lg border bg-[var(--r-panel)] text-[var(--r-ink)]";
const border = (on: boolean) => (on ? "border-[var(--r-ink)]" : "border-[var(--r-line)]");
const LABEL = "mb-2 text-[13px] text-[var(--r-muted)]";

const SPACINGS = [
  ["compact", "Compact line spacing", "M3 5h12M3 9h12M3 13h12"],
  ["normal", "Normal line spacing", "M3 4h12M3 9h12M3 14h12"],
  ["relaxed", "Relaxed line spacing", "M3 3h12M3 9h12M3 15h12"],
] as const;
const WIDTHS = [
  ["narrow", "Narrow page", "M6 4v10M12 4v10"],
  ["medium", "Medium page", "M4.5 4v10M13.5 4v10"],
  ["wide", "Wide page", "M2.5 4v10M15.5 4v10"],
] as const;

function Lines({ d }: { d: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Size, typeface, spacing, width, paper and justification, as the design's panel offers. */
export function SettingsPanel({
  settings,
  change,
  close,
}: {
  settings: ReaderSettings;
  change: (next: Partial<ReaderSettings>) => void;
  close: () => void;
}) {
  const player = usePlayer();
  const [music, setMusic] = useState("off");
  const paper = settings.paper;
  return (
    <div
      role="dialog"
      aria-label="Reading settings"
      className="fixed top-[72px] right-5 z-30 flex max-h-[calc(100vh-90px)] w-[340px] max-w-[calc(100vw-40px)] flex-col gap-5 overflow-y-auto rounded-xl border border-[var(--r-line)] bg-[var(--r-panel)] p-5 text-sm shadow-[0_18px_44px_rgb(0_0_0/0.16)]"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">Reading settings</h2>
        <button type="button" onClick={close} aria-label="Close settings" className="flex size-8 items-center justify-center rounded-full">
          <CloseIcon />
        </button>
      </div>
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          aria-label="Smaller text"
          onClick={() => change({ size: Math.max(15, settings.size - 1) })}
          className={`${OPTION} size-11 border-[var(--r-line)] font-literata text-sm`}
        >
          A
        </button>
        <input
          type="range"
          min={15}
          max={30}
          value={settings.size}
          onChange={(e) => change({ size: Number(e.target.value) })}
          aria-label="Text size"
          className="h-1 min-w-0 flex-1 accent-[var(--r-ink)]"
        />
        <button
          type="button"
          aria-label="Larger text"
          onClick={() => change({ size: Math.min(30, settings.size + 1) })}
          className={`${OPTION} size-11 border-[var(--r-line)] font-literata text-xl`}
        >
          A
        </button>
        <span className="w-12 text-right text-[var(--r-muted)] tabular-nums">{settings.size} px</span>
      </div>
      <fieldset>
        <legend className={LABEL}>Typeface</legend>
        <div className="grid grid-cols-4 gap-2">
          {FONTS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={settings.font === f.key}
              onClick={() => change({ font: f.key })}
              className={`${OPTION} ${border(settings.font === f.key)} h-[58px] flex-col gap-0.5`}
            >
              <span className="text-xl" style={{ fontFamily: f.family }}>
                Aa
              </span>
              <span className="text-[11px] text-[var(--r-muted)]">{f.label}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-4">
        {(
          [
            ["Line spacing", SPACINGS, "spacing"],
            ["Page width", WIDTHS, "width"],
          ] as const
        ).map(([legend, options, key]) => (
          <fieldset key={key}>
            <legend className={LABEL}>{legend}</legend>
            <div className="grid grid-cols-3 gap-1.5">
              {options.map(([value, label, d]) => (
                <button
                  key={value}
                  type="button"
                  title={label}
                  aria-label={label}
                  aria-pressed={settings[key] === value}
                  onClick={() => change({ [key]: value })}
                  className={`${OPTION} ${border(settings[key] === value)} h-10`}
                >
                  <Lines d={d} />
                </button>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <fieldset>
        <legend className={LABEL}>Paper</legend>
        <div className="grid grid-cols-4 gap-2">
          {PAPERS.map((p) => {
            const on = paper === p.key;
            return (
              <button
                key={p.key}
                type="button"
                aria-pressed={on}
                onClick={() => change({ paper: on ? null : p.key })}
                title={on ? "Follow the site's day and night again" : undefined}
                className={`${OPTION} ${border(on)} h-[70px] flex-col gap-1.5`}
              >
                <span
                  className="flex size-[34px] items-center justify-center rounded-full border border-[var(--r-line)] font-literata text-[13px]"
                  style={{ background: p.bg, color: p.ink }}
                >
                  Aa
                </span>
                <span className="text-[11px] text-[var(--r-muted)]">{p.label}</span>
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="flex flex-col gap-3.5 border-t border-[var(--r-line)] pt-4">
        <label className="flex items-center justify-between gap-3">
          Justify text
          <input
            type="checkbox"
            checked={settings.justify}
            onChange={(e) => change({ justify: e.target.checked })}
            className="size-5 accent-[var(--r-accent)]"
          />
        </label>
        <label className="flex items-center justify-between gap-3">
          Quiet music while reading
          <select
            value={music}
            onChange={async (e) => {
              const mood = e.target.value;
              setMusic(mood);
              if (mood === "off") return player.pause();
              const [first, ...rest] = await quietMusic(mood);
              if (first) player.toggle(first, [first, ...rest]);
            }}
            className="h-9 rounded-md border border-[var(--r-line)] bg-[var(--r-panel)] px-2 text-sm capitalize"
          >
            <option value="off">Off</option>
            {QUIET_MOODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
