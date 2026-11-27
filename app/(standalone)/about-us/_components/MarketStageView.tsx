import type { PointerEventHandler, ReactNode, Ref } from "react";
import type { MarketRole } from "../_lib/content";
import { nodeColor } from "../_lib/marketField";
import s from "./about.module.css";

/**
 * The discourse market's stage as markup: the orb field's box, the five roles as chips and one
 * caption at a time. The server renders it with the first role (fans) showing and an empty box, so
 * the roles and every caption are in the HTML; `islands/MarketStage.tsx` renders this same view
 * with the orb field (`field`) and the turning caption.
 */
export function MarketStageView({
  roles,
  fieldLabel,
  rolesLabel,
  active = 0,
  field = null,
  onChoose,
  stageRef,
  onPointerEnter,
  onPointerLeave,
}: {
  roles: readonly MarketRole[];
  fieldLabel: string;
  rolesLabel: string;
  active?: number;
  field?: ReactNode;
  onChoose?: (index: number) => void;
  stageRef?: Ref<HTMLDivElement>;
  onPointerEnter?: PointerEventHandler<HTMLDivElement>;
  onPointerLeave?: PointerEventHandler<HTMLDivElement>;
}) {
  return (
    <div ref={stageRef} className={s.marketStage} onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      <div className={s.marketBox} role="group" aria-label={fieldLabel}>
        {field}
      </div>
      <ul className={s.marketChips} aria-label={rolesLabel}>
        {roles.map((role, i) => (
          <li key={role.node}>
            <button
              type="button"
              className={s.marketChip}
              aria-pressed={i === active}
              style={{ "--c": nodeColor(role.node) } as React.CSSProperties}
              onClick={onChoose && (() => onChoose(i))}
            >
              {role.name}
            </button>
          </li>
        ))}
      </ul>
      <div className={s.marketCaptions}>
        {roles.map((role, i) => (
          <p key={role.node} className={s.marketCaption} data-on={i === active ? "" : undefined}>
            <b>{role.name}</b> {role.line}
          </p>
        ))}
      </div>
    </div>
  );
}
