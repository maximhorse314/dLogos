import { SidebarFrame } from "./sidebar/SidebarFrame";
import { SidebarNav } from "./sidebar/SidebarNav";
import { SidebarFavoritesSlot } from "./viewerSlots";

/**
 * The signed-in left sidebar — production's `components/LeftSidebar.tsx`
 * (md+ only, fixed, w-16 collapsed / w-64 expanded, starts collapsed).
 *
 * - Frame, logo row and collapse toggle: `SidebarFrame` (client — the state).
 * - Nav: `SidebarNav` (client — active item from `usePathname`).
 * - "Your Favorites": a viewer slot (the viewer action's list, a skeleton until
 *   it answers); filter/search/sort/view is a client island over the rows.
 * - "Add favorites" → `open_onboarding_flow` → `AppShell`'s `OnboardingLauncher`
 *   fetches the onboarding flow on that first click (next/dynamic).
 *
 * No link here prefetches.
 *
 * Layout contract: the collapse state is published as `data-sidebar` on
 * `<html>` ("expanded" | "collapsed"; absent before hydration = collapsed).
 * The content column offsets itself in CSS:
 *   `md:pt-14 md:ml-16 md:transition-[margin-left] md:duration-300
 *    md:[html[data-sidebar=expanded]_&]:ml-64`
 */
export function SiteSidebar() {
  return (
    <SidebarFrame>
      <SidebarNav />
      <div className="mx-3 my-1.5 border-t border-gray-200 dark:border-[#251d3a]" />
      <SidebarFavoritesSlot />
    </SidebarFrame>
  );
}
