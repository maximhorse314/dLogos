import type { ReactNode } from "react";
import s from "./landing.module.css";

/**
 * One featured card's pills (Comments / Questions / Topics), with no JavaScript: each pill is a
 * label over a visually hidden radio, and the checked radio picks the panel in CSS
 * (`.fnDetail:has(...)`, landing.module.css). Every panel stays laid out (grid-stacked), so
 * switching cannot resize the card. `group` names the radios, one set per card.
 */
export function FeaturedTabs({ group, tabs }: { group: string; tabs: { key: string; label: string; count: number; panel: ReactNode }[] }) {
  return (
    <div className={s.fnDetail}>
      <div className={s.fnTabs} role="radiogroup" aria-label="What supporters filed">
        {tabs.map((t, i) => (
          <label key={t.key} className={s.fnTab}>
            <input type="radio" name={group} value={t.key} defaultChecked={i === 0} className={`${s.srOnly} ${s.fnTabInput}`} />
            {t.label} <span className={s.fnTabCount}>{t.count}</span>
          </label>
        ))}
      </div>
      <div className={s.fnPanels}>
        {tabs.map((t) => (
          <div key={t.key} data-tab={t.key} className={s.fnPanel}>
            {t.panel}
          </div>
        ))}
      </div>
    </div>
  );
}
