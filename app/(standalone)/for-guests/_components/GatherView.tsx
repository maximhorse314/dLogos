import type { Ref } from "react";
import { ASKS } from "../_lib/content";
import s from "./guests.module.css";

/** Scattered spots in percent of the field, from the design; `xn` keeps each ask whole on a phone. */
const SLOTS = [
  { x: 4, xn: 4, y: 6, r: -4 },
  { x: 46, xn: 20, y: 4, r: 3 },
  { x: 16, xn: 8, y: 22, r: 2 },
  { x: 50, xn: 24, y: 36, r: -3 },
  { x: 2, xn: 2, y: 52, r: 3 },
  { x: 38, xn: 16, y: 66, r: -2 },
  { x: 12, xn: 6, y: 82, r: 4 },
];

type Vars = React.CSSProperties & Record<`--${string}`, string>;

/**
 * The asks, scattered or counted: seven examples of what fans post about a guest, strewn across
 * the panel the way they are strewn across X, inboxes and petitions, or gathered into one list on
 * "your page". One state of it, as markup: the server renders it scattered (under reduced motion
 * the CSS rests the asks gathered) and `islands/GatherPanel.tsx` renders this same view as it
 * loops. The asks are examples, not quotes, and the panel says so.
 */
export function GatherView({ gathered, panelRef }: { gathered: boolean; panelRef?: Ref<HTMLDivElement> }) {
  const platforms = new Set(ASKS.map((a) => a.source)).size;

  return (
    <div ref={panelRef} className={s.gather} data-gathered={gathered ? "" : undefined}>
      <div className={s.gatherHead}>
        <span className={s.gatherLabel}>Your page</span>
        <span className={s.exampleChip}>Examples</span>
      </div>
      <div
        className={s.gatherField}
        role="img"
        aria-label={`Seven example asks for a guest, posted on ${platforms} different platforms, gathered into one list on the guest's page.`}
      >
        {ASKS.map((ask, i) => {
          const slot = SLOTS[i % SLOTS.length];
          const style: Vars = {
            "--x": `${slot.x}%`,
            "--x-narrow": `${slot.xn}%`,
            "--y": `${slot.y}%`,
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
          <span className={s.gatherWhenScattered}>Scattered across {platforms} platforms. Nobody counts them.</span>
          <span className={s.gatherWhenGathered}>On one page, counted.</span>
        </span>
        <span className={s.gatherCount}>{ASKS.length} asks</span>
      </div>
    </div>
  );
}
