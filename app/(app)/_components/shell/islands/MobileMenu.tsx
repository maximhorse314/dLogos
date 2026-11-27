"use client";

import dynamic from "next/dynamic";
import { useRef, useState, type ReactNode } from "react";

const MobileMenuSheet = dynamic(() => import("./MobileMenuSheet").then((m) => m.MobileMenuSheet), {
  ssr: false,
  loading: () => null,
});

/**
 * The mobile bar's hamburger (production `MobileMenu` with `bareTrigger`).
 * The sheet — Radix Dialog and all — is fetched on the first tap; its
 * contents (`header`, `children`, `footer`) are server-rendered.
 */
export function MobileMenuTrigger({
  triggerClassName,
  icon,
  header,
  footer,
  children,
}: {
  triggerClassName: string;
  icon: ReactNode;
  /** Avatar + name, rendered around the sheet's "Signed in as" title. */
  header: { avatar: ReactNode; name: ReactNode };
  footer: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label="Menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
      >
        {icon}
      </button>
      {mounted && (
        <MobileMenuSheet open={open} onOpenChange={setOpen} header={header} footer={footer} returnFocusTo={triggerRef}>
          {children}
        </MobileMenuSheet>
      )}
    </>
  );
}
