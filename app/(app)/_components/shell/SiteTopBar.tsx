import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { MoonIcon, SunIcon } from "@radix-ui/react-icons";
import { HelpCircle, Home, Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { buttonVariants as atomButtonVariants } from "@/components/ui/atoms/button/Button";
import { cn } from "@/utils/utils";
import { ChromeDialogs } from "./islands/ChromeDialogs";
import { OpenDialogButton, RotatingNominateCta, ThemeToggleButton } from "./islands/ChromeControls";
import { ModKey } from "./islands/ModKey";
import { AdminMenuSlot, NotificationBellSlot, ProfileMenuSlot } from "./viewerSlots";

const PILL_ICON = "w-4 h-4 text-gray-500 dark:text-[#7e7287]";
const PILL_BUTTON = "p-1.5 hover:bg-gray-200 dark:hover:bg-[#3a3152] rounded-full transition-colors";
const KBD =
  "px-2 py-1 rounded bg-gray-100 dark:bg-[#0e0b16] border border-gray-300 dark:border-[#3a3152] text-xs font-medium text-gray-500 dark:text-[#7e7287]";
const GHOST_PILL =
  "font-medium text-gray-600 dark:text-[#a89dba] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a]";

/**
 * The signed-in desktop top bar — production `TopNavbar` (as AppShell mounts
 * it, in a `hidden md:block` wrapper), as a Server Component. Markup and
 * classes are TopNavbar's; the islands carry only clicks.
 *
 * - Static (the app shell, docs/playbooks/caching.md §3): the whole bar.
 * - Viewer slots (viewerSlots.tsx, a skeleton until the viewer action answers): the Admin
 *   menu, the profile chip + menu, the notification count.
 * - Client: dropdown open/close (Radix loaded on first use), theme toggle,
 *   the rotating CTA, the dialog triggers. Search, Feedback and Help are
 *   hosted by `ChromeDialogs` (mounted here for both bars) and load on first open.
 *
 * The sidebar placeholder follows the sidebar's collapsed/expanded state via
 * `html[data-sidebar=expanded]`, set by the sidebar island — no re-render.
 * No link prefetches.
 */
export function SiteTopBar() {
  return (
    <>
      <div className="hidden md:block">
        <div className="fixed top-0 left-0 right-0 h-14 flex items-center z-40">
          {/* Sidebar placeholder — matches the sidebar's width. */}
          <div className="flex-shrink-0 md:block hidden transition-all duration-150 h-full bg-white dark:bg-[#0e0b16] border-r border-gray-200 dark:border-[#251d3a] w-16 [[data-sidebar=expanded]_&]:w-64" />

          <div className="flex-1 h-full bg-white dark:bg-[#0e0b16] border-b border-gray-200 dark:border-[#251d3a] flex items-center px-4">
            <div className="flex items-center gap-4 ml-16">
              {/* The house goes to /explore (production, 2026-09-26); the sidebar's
                  Activity item still reaches the fan home at `/`. */}
              <SiteLink href="/explore"
                className="p-1.5 hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-lg transition-colors"
                title="Go to Explore"
                aria-label="Go to Explore"
              >
                <Home className="w-4 h-4 text-gray-500 dark:text-[#7e7287]" />
              </SiteLink>

              <OpenDialogButton
                dialog="search"
                className="w-[450px] max-w-[450px] min-w-[280px] h-10 flex items-center gap-3 px-4 py-2.5 rounded-lg border border-gray-300 dark:border-[#3a3152] bg-gray-50 dark:bg-[#0e0b16] hover:border-gray-400 dark:hover:border-[#635a6e] transition-colors text-left"
                aria-label="Open search"
              >
                <Search className="text-gray-500 dark:text-[#7e7287] w-4 h-4" />
                <span className="flex-1 text-sm text-gray-400 dark:text-[#635a6e]">
                  Search podcasts, speakers, nominations...
                </span>
                <div className="flex items-center gap-1">
                  <kbd className={KBD}>
                    <ModKey />
                  </kbd>
                  <kbd className={KBD}>K</kbd>
                </div>
              </OpenDialogButton>
            </div>

            <div className="ml-auto flex items-center gap-2 flex-shrink-0">
              {/* Admins only, so no space to hold; hidden while the admin views pages as a fan (the banner is the way back). */}
              <AdminMenuSlot />

              <RotatingNominateCta
                className={cn(atomButtonVariants({ variant: "primary", size: "sm" }), "font-medium h-8 px-3 text-sm mx-0")}
              />

              <OpenDialogButton
                dialog="feedback"
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }), GHOST_PILL)}
              >
                Feedback
              </OpenDialogButton>

              <div className="flex items-center bg-gray-100 dark:bg-[#251d3a] rounded-full p-0.5">
                <OpenDialogButton dialog="help" className={PILL_BUTTON} title="Get help">
                  <HelpCircle className={PILL_ICON} />
                </OpenDialogButton>

                <ThemeToggleButton className={PILL_BUTTON}>
                  <SunIcon className={`${PILL_ICON} hidden dark:block`} />
                  <MoonIcon className={`${PILL_ICON} dark:hidden`} />
                </ThemeToggleButton>

                <NotificationBellSlot />
              </div>

              <ProfileMenuSlot />
            </div>
          </div>
        </div>
      </div>

      {/* Outside the md-only wrapper: it hosts the mobile bar's search too. */}
      <ChromeDialogs />
    </>
  );
}
