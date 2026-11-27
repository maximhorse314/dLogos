import type { Ref } from "react";
import { ASKS, COPY } from "../_lib/content";
import s from "./beneficiaries.module.css";

/**
 * Scattered spots in percent of the field, from the design. On a phone (`xn`,
 * `yn`) the asks step down the panel instead, each at its own height, so no
 * ask covers another's words.
 */
const SLOTS = [
  { x: 4, xn: 4, y: 6, yn: 3, r: -4 },
  { x: 44, xn: 14, y: 4, yn: 16, r: 3 },
  { x: 16, xn: 6, y: 22, yn: 29, r: 2 },
  { x: 48, xn: 18, y: 36, yn: 42, r: -3 },
  { x: 2, xn: 2, y: 52, yn: 55, r: 3 },
  { x: 36, xn: 12, y: 66, yn: 68, r: -2 },
  { x: 12, xn: 5, y: 82, yn: 81, r: 4 },
];

type Vars = React.CSSProperties & Record<`--${string}`, string>;

/**
 * The asks, scattered or gathered: seven examples of what a cause posts, and of fans asking where
 * to give, strewn across the panel the way they are strewn across inboxes, feeds and petitions, or
 * lined up beside one conversation. One state of it, as markup: the server renders it scattered
 * (under reduced motion the CSS rests the asks gathered) and `islands/GatherPanel.tsx` renders this
 * same view as it loops.
 */
export function GatherView({ gathered, panelRef }: { gathered: boolean; panelRef?: Ref<HTMLDivElement> }) {
  const platforms = new Set(ASKS.map((a) => a.source)).size;
  const copy = COPY.problem;

  return (
    <div ref={panelRef} className={s.gather} data-gathered={gathered ? "" : undefined}>
      <div className={s.gatherHead}>
        <span className={s.gatherLabel}>{copy.panelLabel}</span>
        <span className={s.exampleChip}>{copy.examples}</span>
      </div>
      <div className={s.gatherField} role="img" aria-label={copy.panelAria(ASKS.length, platforms)}>
        {ASKS.map((ask, i) => {
          const slot = SLOTS[i % SLOTS.length];
          const style: Vars = {
            "--x": `${slot.x}%`,
            "--x-narrow": `${slot.xn}%`,
            "--y": `${slot.y}%`,
            "--y-narrow": `${slot.yn}%`,
            "--r": `${slot.r}deg`,
            "--i": String(i),
            // Gathering runs top to bottom; scattering runs bottom to top.
            "--in": `${i * 70}ms`,
            "--out": `${(ASKS.length - 1 - i) * 40}ms`,
          };
          return (
            <span key={`${ask.source}-${i}`} className={s.ask} data-source={ask.source} style={style} aria-hidden="true">
              <span className={s.askSource}>{ask.source}</span>
              <span className={s.askText}>{ask.text}</span>
            </span>
          );
        })}
      </div>
      <div className={s.gatherFoot} aria-hidden="true">
        <span className={s.gatherStates}>
          <span className={s.gatherWhenScattered}>{copy.scattered(platforms)}</span>
          <span className={s.gatherWhenGathered}>{copy.gathered}</span>
        </span>
        <span className={s.gatherCount}>{copy.count(ASKS.length)}</span>
      </div>
    </div>
  );
}
