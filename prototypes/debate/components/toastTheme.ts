"use client";

/**
 * Returns the sonner `className` to apply so toasts match the current page theme:
 *   - dark mode  → near-black background, white text
 *   - light mode → white background, dark text
 * Reads the `dark` class on <html> at call time. Use leading `!` so we win over
 * sonner's default `bg-popover` styling.
 */
export function debateToastClassName(): string {
  if (typeof document === "undefined") {
    // SSR fallback — render dark, will be replaced on the next client render.
    return "!bg-[#101010] !text-white !border !border-white/10";
  }
  const isDark = document.documentElement.classList.contains("dark");
  return isDark
    ? "!bg-[#101010] !text-white !border !border-white/10"
    : "!bg-white !text-neutral-900 !border !border-neutral-200 !shadow-lg";
}
