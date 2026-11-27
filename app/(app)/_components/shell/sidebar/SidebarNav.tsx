"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { clsx } from "clsx";
import { Activity, BarChart3, Compass, Dices, Mic, Users, Vote } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useSidebarState } from "./SidebarFrame";

/** The sidebar's destinations, in order (the mobile menu, `MobileMenuBody`, lists the same). */
const NAV_ITEMS = [
  { name: "Explore", icon: Compass, href: "/explore" },
  { name: "Nominations", icon: Vote, href: "/nominations" },
  { name: "Podcasts", icon: Mic, href: "/podcasts" },
  { name: "Speakers", icon: Users, href: "/speakers" },
  { name: "Polls", icon: BarChart3, href: "/polls" },
  // Spin: the slot machine for conversations (full screen, /spin).
  { name: "Spin", icon: Dices, href: "/spin" },
  // "/" is the fan's dashboard once signed in.
  { name: "Activity", icon: Activity, href: "/home" },
];

/**
 * The nav list. A client island only because the active item follows the
 * current path (`usePathname` — a layout isn't re-rendered on navigation, so
 * a server-passed path would go stale) and the labels/tooltips follow the
 * collapse state. No prefetching: `prefetch={false}` and none of production's
 * hover `router.prefetch`.
 *
 * The path is unknown while a page with an unbuilt dynamic param prerenders its shell, so the read
 * sits behind a `<Suspense>` whose fallback is the same list with no item active (Next's
 * blocking-prerender-client-hook); every built page has the path and never shows the fallback.
 */
export function SidebarNav() {
  return (
    <Suspense fallback={<NavList pathname={null} />}>
      <PathNavList />
    </Suspense>
  );
}

function PathNavList() {
  return <NavList pathname={usePathname() ?? "/"} />;
}

function NavList({ pathname }: { pathname: string | null }) {
  const { collapsed } = useSidebarState();

  return (
    <nav className="px-3 py-2 space-y-0.5">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = pathname !== null && (pathname === item.href || pathname.startsWith(item.href + "/"));
        const link = (
          <SiteLink
            key={item.name}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={clsx(
              "w-full flex items-center rounded-lg transition-all duration-200",
              "hover:bg-gray-100 dark:hover:bg-[#251d3a]",
              isActive ? "bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba]" : "text-gray-500 dark:text-[#7e7287]",
              collapsed ? "justify-center px-2 py-2.5" : "gap-2 px-2 py-2",
            )}
          >
            <Icon className="w-4 h-4 flex-shrink-0" />
            {!collapsed && <span className="font-medium text-sm">{item.name}</span>}
          </SiteLink>
        );

        return collapsed ? (
          <Tooltip key={item.name}>
            <TooltipTrigger asChild>{link}</TooltipTrigger>
            <TooltipContent side="right">
              <p>{item.name}</p>
            </TooltipContent>
          </Tooltip>
        ) : (
          link
        );
      })}
    </nav>
  );
}
