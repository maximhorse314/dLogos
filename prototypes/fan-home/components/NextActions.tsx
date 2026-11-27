"use client";

import React, { useState } from "react";
import NextLink from "next/link";
import { ArrowRight, RotateCcw, X } from "lucide-react";
import x from "@/app/(app)/home/_components/dashboard/fanHome.module.css";
import type { ActionRow } from "./types";

/**
 * The launchpad's daily surface. Rows come from the page (the SAME derived
 * list the masthead tagline counts) and each links to the step's own control,
 * not just the top of the nomination page (see stepHref in fanLogic).
 *
 * The X dismisses a row for this visit; a "Dismissed" toggle in the header
 * gets them back, so nothing a fan clears is gone for good. Dismissal is view
 * state, never a data write — reading a nudge is not the same as doing it.
 */
export function NextActions({
  rows,
  dismissed,
  onDismiss,
  onRestore,
}: {
  rows: ActionRow[];
  dismissed: ActionRow[];
  onDismiss: (id: string) => void;
  onRestore: (id: string) => void;
}) {
  const [showDismissed, setShowDismissed] = useState(false);
  if (rows.length === 0 && dismissed.length === 0) return null;

  return (
    <section aria-labelledby="next-actions-h" className={x.panelLead} data-next-actions>
      <div className={x.panelHead}>
        <h2 id="next-actions-h" className={x.panelTitle}>
          Next actions
        </h2>
        {dismissed.length > 0 && (
          <button
            type="button"
            data-toggle-dismissed
            aria-expanded={showDismissed}
            onClick={() => setShowDismissed((v) => !v)}
            className={x.ghostBtn}
          >
            {showDismissed ? "Hide dismissed" : `Dismissed (${dismissed.length})`}
          </button>
        )}
      </div>

      <ul className={x.rowList}>
        {rows.map((r) => (
          <li key={r.id} className={x.row}>
            <NextLink href={r.href} className={x.rowLink}>
              <span className={`${x.chip} ${x.chipViolet} ${x.chipWide}`}>{r.chip}</span>
              <span className={x.rowBody}>
                <span className={x.rowLabel}>{r.label}</span>
                <span className={x.rowDetail}>{r.detail}</span>
              </span>
              <ArrowRight className={x.rowArrow} aria-hidden="true" />
            </NextLink>
            <button
              type="button"
              data-dismiss-action={r.id}
              aria-label={`Dismiss: ${r.label}`}
              onClick={() => onDismiss(r.id)}
              className={x.iconBtn}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </li>
        ))}

        {showDismissed &&
          dismissed.map((r) => (
            <li key={r.id} data-dismissed-row={r.id} className={`${x.row} ${x.rowDim}`}>
              <NextLink href={r.href} className={x.rowLink}>
                <span className={`${x.chip} ${x.chipLine} ${x.chipWide}`}>{r.chip}</span>
                <span className={`${x.rowBody} ${x.rowStruck}`}>{r.label}</span>
              </NextLink>
              <button
                type="button"
                data-restore-action={r.id}
                aria-label={`Restore: ${r.label}`}
                onClick={() => onRestore(r.id)}
                className={x.iconBtn}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
      </ul>

      {rows.length === 0 && !showDismissed && (
        <p className={x.panelNote}>All caught up. Nothing waiting on you.</p>
      )}
    </section>
  );
}
