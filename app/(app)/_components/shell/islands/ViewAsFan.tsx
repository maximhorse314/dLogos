"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Eye } from "lucide-react";
import { setViewAsFan, useViewAsFan, VIEW_AS_FAN_COPY } from "@/lib/admin/viewAsFan";

/**
 * "View as a fan" in the App chrome (`lib/admin/viewAsFan.ts`; production's
 * `components/admin/ViewAsFanBanner` + TopNavbar/MobileMenu, copied and
 * converted). `initial` is the cookie as `AppShell` read it on the server, so
 * the first byte already matches the mode; after hydration each island follows
 * the cookie live, which is how a switch from the hub's header (a shared
 * component that only sets the cookie) reaches the chrome without a refresh.
 */

/** Admin chrome the mode hides: the Admin menu, the mobile menu's admin rows. */
export function HideInFanView({ initial, children }: { initial: boolean; children: ReactNode }) {
  return useViewAsFan(initial) ? null : <>{children}</>;
}

/** Turns the mode on. Forwards its ref and props so `DropdownMenuItem asChild` can wrap it. */
export const EnterFanViewButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  function EnterFanViewButton({ onClick, children, ...rest }, ref) {
    return (
      <button
        type="button"
        ref={ref}
        {...rest}
        onClick={(e) => {
          onClick?.(e);
          setViewAsFan(true);
        }}
      >
        {children}
      </button>
    );
  },
);

/**
 * The way out, at the top of the content column while the mode is on. Mounted
 * only in the signed-in shell; admins and podcast managers are the only ones
 * who can turn the mode on (the Admin menu, the hub's header), and the hub
 * island hides in it, so this is the exit for both.
 */
export function ViewAsFanBanner({ initial }: { initial: boolean }) {
  if (!useViewAsFan(initial)) return null;
  return (
    <div
      role="region"
      aria-label="Fan view"
      data-view-as-fan-banner
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-b border-gray-200 bg-[#251633] px-4 py-2 font-author text-sm text-white dark:border-[#251d3a] dark:bg-[#1a1428]"
    >
      <Eye className="h-4 w-4 flex-shrink-0 text-dld-gold2" aria-hidden />
      <span>{VIEW_AS_FAN_COPY.banner}</span>
      <button
        type="button"
        onClick={() => setViewAsFan(false)}
        className="min-h-[32px] rounded-full bg-white px-3.5 text-[13px] font-medium text-[#251633] transition-colors hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        {VIEW_AS_FAN_COPY.exit}
      </button>
    </div>
  );
}
