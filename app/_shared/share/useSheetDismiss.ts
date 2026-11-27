"use client";

import { useEffect } from "react";

/**
 * The share sheets' body scroll lock + Escape, as the originals do them.
 * `pin` is `V3ShareModal`'s lock (body fixed at the current scroll, restored
 * on close); without it, `UniversalShare`'s (`overflow: hidden` only).
 */
export function useSheetDismiss(onClose: () => void, { pin }: { pin: boolean }) {
  useEffect(() => {
    const body = document.body.style;
    if (!pin) {
      body.overflow = "hidden";
      return () => {
        body.overflow = "";
      };
    }
    const scrollY = window.scrollY;
    body.position = "fixed";
    body.top = `-${scrollY}px`;
    body.width = "100%";
    body.overflow = "hidden";
    return () => {
      body.position = "";
      body.top = "";
      body.width = "";
      body.overflow = "";
      window.scrollTo(0, scrollY);
    };
  }, [pin]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
}
