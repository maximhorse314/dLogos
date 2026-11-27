"use client";

import { useCallback, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useSheetDismiss } from "@/app/_shared/share/useSheetDismiss";
import m from "@/app/_shared/share/shareSheet.module.css";
import s from "./pledges.module.css";

/**
 * A cause's card shows two lines of its mission and a cropped cover photo. Tapping either opens
 * the whole cause: a centred card on desktop and a bottom drawer on phones, the same shell and
 * motion as the app's share sheet (`app/_shared/share/ShareSheet.tsx`).
 *
 * `preview` (what sits in the card) and `children` (the sheet body) are server markup. The sheet
 * portals to <body>, outside the Pledges section, so its root carries the section's tokens
 * (`.causeSheet` in pledges.module.css).
 */
export function CauseSheetTrigger({
  label,
  preview,
  children,
}: {
  /** The trigger's and the dialog's accessible name ("About <cause>"). */
  label: string;
  preview: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button type="button" className={s.causeOpen} aria-label={label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {preview}
      </button>
      {open ? (
        <CauseSheetDialog label={label} onClose={close}>
          {children}
        </CauseSheetDialog>
      ) : null}
    </>
  );
}

function CauseSheetDialog({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  useSheetDismiss(onClose, { pin: true });

  const closeButton = (
    <button type="button" onClick={onClose} aria-label="Close" className={s.sheetClose}>
      <X aria-hidden className="h-5 w-5" />
    </button>
  );

  return createPortal(
    <div className={`${s.causeSheet} fixed inset-0 z-[100] flex flex-col`} role="dialog" aria-modal="true" aria-label={label}>
      <div className="fixed inset-0 bg-black/40 dark:bg-black/60" onClick={onClose} />

      {/* Desktop card */}
      <div className="hidden sm:flex fixed inset-0 items-center justify-center p-4 pointer-events-none">
        <div className={`${m.card} ${s.sheetPanel} pointer-events-auto relative w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl`}>
          <div className={s.sheetBody}>
            {closeButton}
            {children}
          </div>
        </div>
      </div>

      {/* Phone drawer */}
      <div
        className={`${m.drawer} ${s.sheetPanel} sm:hidden fixed inset-x-0 bottom-0 max-h-[90vh] overflow-y-auto rounded-t-2xl shadow-2xl`}
      >
        <div className="flex justify-center pt-3 pb-1">
          <div className="h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600" />
        </div>
        <div className={s.sheetBody}>
          {closeButton}
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
