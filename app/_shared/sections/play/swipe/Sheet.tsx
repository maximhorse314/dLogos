"use client";

import React, { createContext, useContext, useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import s from "./swipe.module.css";

/**
 * Where sheets portal to: the page root, which wears the site-token `.root`. A
 * portal to <body> would leave every var() token undefined (g106).
 */
export const SheetPortal = createContext<HTMLElement | null>(null);

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  sub?: React.ReactNode;
  /** Wider on a large screen, for the share deck. */
  wide?: boolean;
  name: string;
  /** Anything above the title (the room's photo). */
  lead?: React.ReactNode;
  /** A `SheetBody`, and a `SheetFoot` when the sheet has actions. */
  children: React.ReactNode;
  /** Focus a field on open (say why), rather than the sheet itself. */
  initialFocus?: React.RefObject<HTMLElement | null>;
}

/**
 * The one frame every follow-up lives in: say why, share, the room, the
 * filter. A bottom sheet on a phone, a centred panel on a large screen. Radix
 * Dialog underneath, so focus is trapped, Escape closes, and the title labels
 * it for a screen reader.
 */
export function Sheet({ open, onClose, title, sub, wide = false, name, lead, children, initialFocus }: SheetProps) {
  const container = useContext(SheetPortal);
  const content = useRef<HTMLDivElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal container={container ?? undefined}>
        <Dialog.Overlay className={s.overlay} />
        <Dialog.Content
          ref={content}
          className={`${s.sheet} ${wide ? s.sheetWide : ""}`}
          data-swipe-sheet={name}
          // Focus the sheet itself unless a field asked for it: a phone should not raise its keyboard uninvited.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (initialFocus?.current ?? content.current)?.focus();
          }}
          {...(sub ? {} : { "aria-describedby": undefined })}
        >
          <span className={s.grab} aria-hidden />
          {lead}
          <div className={s.sheetHead}>
            <div className={s.sheetHeadText}>
              <Dialog.Title className={s.sheetTitle}>{title}</Dialog.Title>
              {sub && <Dialog.Description className={s.sheetSub}>{sub}</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <button type="button" className={s.iconBtn} aria-label="Close" data-swipe-close>
                <X className="h-4 w-4" aria-hidden />
              </button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** The scrolling middle of a sheet. */
export function SheetBody({ children }: { children: React.ReactNode }) {
  return <div className={s.sheetBody}>{children}</div>;
}

/** The actions, pinned under the body. */
export function SheetFoot({ children }: { children: React.ReactNode }) {
  return <div className={s.sheetFoot}>{children}</div>;
}
