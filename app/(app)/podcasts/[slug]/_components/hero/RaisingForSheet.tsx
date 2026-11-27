"use client";

import { useCallback, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useSheetDismiss } from "@/app/_shared/share/useSheetDismiss";
import m from "@/app/_shared/share/shareSheet.module.css";
import s from "./raisingFor.module.css";

/**
 * A "Raising for" card opens its cause: a centred card on desktop, a bottom drawer on phones, the
 * share sheet's shell and motion (as the nomination page's `CauseSheet`). `preview` (the card) and
 * `children` (the sheet body) are server markup; this island only holds open/closed.
 */
export function RaisingForSheet({ label, preview, children }: { label: string; preview: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" className={s.trigger} aria-label={label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {preview}
      </button>
      {open ? (
        <SheetDialog label={label} onClose={close}>
          {children}
        </SheetDialog>
      ) : null}
    </>
  );
}

function SheetDialog({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  useSheetDismiss(onClose, { pin: true });
  const closeButton = (
    <button type="button" onClick={onClose} aria-label="Close" className={s.close}>
      <X aria-hidden />
    </button>
  );
  return createPortal(
    <div className={s.sheetRoot} role="dialog" aria-modal="true" aria-label={label}>
      <div className={s.scrim} onClick={onClose} />
      <div className={s.desk}>
        <div className={`${m.card} ${s.panel} ${s.deskPanel}`}>
          {closeButton}
          {children}
        </div>
      </div>
      <div className={`${m.drawer} ${s.panel} ${s.drawer}`}>
        <div className={s.grabber} aria-hidden>
          <span />
        </div>
        {closeButton}
        {children}
      </div>
    </div>,
    document.body,
  );
}
