"use client";

import type { ReactNode } from "react";
import s from "../siteFooter.module.css";

/**
 * The strip's marquee track, laid out in the browser from one copy of each chip: `chips` (in the
 * tab order) and `copies` (the same chips out of it), each serialized once in the RSC payload.
 * The first set repeats the chips until it holds `fill`, so one set is wider than a wide screen;
 * the second, hidden from assistive tech, exists only so the translate can wrap. Renders the
 * same HTML the server did, so nothing moves on hydration.
 */
export function StripLoop({
  chips,
  copies,
  fill,
  style,
}: {
  chips: ReactNode[];
  copies: ReactNode[];
  fill: number;
  style: React.CSSProperties;
}) {
  const n = chips.length;
  const first = Array.from({ length: fill }, (_, i) => (i < n ? chips[i] : copies[i % n]));
  const second = Array.from({ length: fill }, (_, i) => copies[i % n]);
  return (
    <div className={s.stripTrack} style={style}>
      <ul className={s.stripSet}>
        {first.map((chip, i) => (
          <li key={i}>{chip}</li>
        ))}
      </ul>
      <ul className={s.stripSet} aria-hidden="true">
        {second.map((chip, i) => (
          <li key={i}>{chip}</li>
        ))}
      </ul>
    </div>
  );
}
