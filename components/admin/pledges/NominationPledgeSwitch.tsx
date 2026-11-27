"use client";

import React from "react";
import e from "@/components/explore-delphi/explore.module.css";
import h from "@/components/admin/hub/hub.module.css";
import { HUB_COPY } from "@/components/admin/hub/copy";
import type { NominationPledgeOverride } from "@/lib/pledging/pledgeSwitch";

const C = HUB_COPY.overview.nominationPledging;

/**
 * ONE control for a nomination's own pledging setting, shared by the Admin Hub's Overview
 * and the /admin Pledges pane so the choice reads the same wherever an admin sets it.
 * Three choices: follow the show (and say what the show is set to), on, or off.
 */
export function NominationPledgeSwitch({
  show,
  value,
  onChange,
  disabled,
}: {
  /** The show's switch, so "Use show" can say what that means today. */
  show: boolean;
  value: NominationPledgeOverride;
  onChange: (value: NominationPledgeOverride) => void;
  disabled?: boolean;
}) {
  const options: Array<{ value: NominationPledgeOverride; label: string }> = [
    { value: null, label: C.useShow(show) },
    { value: true, label: C.on },
    { value: false, label: C.off },
  ];
  return (
    <div className={h.actions} role="group" aria-label={C.groupLabel} data-nomination-pledge-switch="">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            className={`${selected ? e.btnPrimary : e.btnSecondary} ${h.btnSm}`}
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => {
              if (!selected) onChange(option.value);
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** The one-line answer under the control: what fans get on this nomination, and why. */
export function nominationPledgeHint(show: boolean, value: NominationPledgeOverride): string {
  if (value === null) return C.follows(show);
  return value ? C.forcedOn : C.forcedOff;
}
