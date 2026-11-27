"use client";

import React from "react";

interface ToggleProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "onToggle"> {
  on: boolean;
  onToggle: () => void;
  /** Accessible name. The switch renders no visible text unless `caption` is set. */
  label: string;
  /** Optional mono caption left of the track, inside the same hit target. */
  caption?: string;
}

/**
 * THE studio switch. Three hand-rolled `role="switch"` sliders coexisted
 * (page sections, settings, vote widget) at two sizes, and the widget's knob
 * was `bg-white` — vocabulary the palette remap re-points at the SURFACE
 * token, which in dark is 3.5% white: an invisible knob on a violet track,
 * i.e. the broken toggle. One component, on the `.hs4-sw*` recipe that lives
 * outside the remapped vocabulary, so the states stay legible in both themes.
 *
 * The knob moves by transform (not `left` + `transition-all`): interruptible,
 * compositable, and the transition names exactly what changes. The `before`
 * pseudo pads the hit target to ~40px tall around a 24px track.
 */
export function Toggle({ on, onToggle, label, caption, className, ...rest }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className={`relative flex flex-shrink-0 items-center gap-2.5 before:absolute before:-inset-x-1 before:-inset-y-2 before:content-[''] ${
        className ?? ""
      }`}
      {...rest}
    >
      {caption && <span className="font-mono hs4-k">{caption}</span>}
      <span
        aria-hidden
        className={`hs4-sw flex h-6 w-11 flex-shrink-0 items-center rounded-full p-0.5 transition-colors ${
          on ? "hs4-sw-on" : ""
        }`}
      >
        <span
          className={`hs4-sw-knob h-5 w-5 rounded-full transition-transform ${
            on ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}
