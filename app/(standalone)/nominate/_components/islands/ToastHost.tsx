"use client";

import dynamic from "next/dynamic";

/**
 * Sonner's toaster for the whole flow, mounted once in the flow layout and never
 * in the first paint's JS. In the layout, not per step: Next keeps a step it left
 * mounted but hidden, so a toast fired on Shape stayed in Shape's hidden toaster
 * and never showed on Rally. Bottom right, out of the way of the step's buttons.
 * Callers `await import("sonner")` for `toast`, the same module instance.
 */
const Toaster = dynamic(() => import("sonner").then((m) => m.Toaster), { ssr: false });

export function ToastHost() {
  return (
    <Toaster
      position="bottom-right"
      richColors
      closeButton
      toastOptions={{ className: "border border-white/10 bg-[#101010] text-white" }}
    />
  );
}
