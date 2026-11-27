"use client";

import Image from "next/image";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * The sidebar's one piece of shared state: collapsed or expanded.
 *
 * Production keeps it in `SidebarContext` and re-renders the whole app shell
 * on a toggle (the `<main>` margin is a prop). Here the page never re-renders:
 * the toggle writes `data-sidebar="collapsed" | "expanded"` onto `<html>` in
 * the same event, and the layout's content offset is pure CSS keyed on it
 * (see the layout contract in `SiteSidebar.tsx`). Before hydration the
 * attribute is absent, which the CSS treats as collapsed — production's
 * initial state (it starts collapsed and never persists).
 *
 * Inside the sidebar, server-rendered parts style themselves off the
 * `<aside>`'s `data-state` (Tailwind `group/sb` variants); the client parts
 * read `useSidebarState()`.
 */

interface SidebarState {
  collapsed: boolean;
  toggle: () => void;
}

const SidebarStateContext = createContext<SidebarState>({ collapsed: true, toggle: () => {} });

export function useSidebarState(): SidebarState {
  return useContext(SidebarStateContext);
}

function SidebarHeader() {
  const { collapsed, toggle } = useSidebarState();
  return (
    <div className={collapsed ? "h-14 px-3 flex items-center justify-center" : "h-14 px-3 flex items-center justify-between"}>
      {collapsed ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={toggle}
              className="flex items-center justify-center group p-1.5 hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-lg transition-colors"
            >
              <div className="w-6 h-6 flex items-center justify-center">
                <Image
                  src="/dLogos_logo.svg"
                  alt="dLogos"
                  width={20}
                  height={20}
                  className="h-5 w-5 object-contain group-hover:hidden"
                />
                <PanelLeftOpen className="w-4 h-4 text-gray-500 dark:text-[#7e7287] hidden group-hover:block" />
              </div>
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            <p>Open sidebar</p>
          </TooltipContent>
        </Tooltip>
      ) : (
        <>
          <SiteLink href="/" className="flex items-center overflow-hidden pl-2 cursor-pointer">
            <Image
              src="/dLogos_full_text_white.svg"
              alt="dLogos"
              width={120}
              height={24}
              className="h-6 w-auto object-contain dark:block hidden"
            />
            <Image
              src="/dLogos_full_text_black.svg"
              alt="dLogos"
              width={120}
              height={24}
              className="h-6 w-auto object-contain dark:hidden block"
            />
          </SiteLink>

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={toggle}
                className="p-1.5 hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-lg transition-colors flex-shrink-0"
              >
                <PanelLeftClose className="w-5 h-5 text-gray-500 dark:text-[#7e7287]" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">
              <p>Collapse sidebar</p>
            </TooltipContent>
          </Tooltip>
        </>
      )}
    </div>
  );
}

/** Production's `LeftSidebar` container + its logo row; the nav and the
 *  favorites panel arrive as children. */
export function SidebarFrame({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(true);

  // Written in the click handler, not an effect, so the content offset moves
  // in the same frame as the sidebar's own width.
  const toggle = useCallback(() => {
    const next = !collapsed;
    document.documentElement.dataset.sidebar = next ? "collapsed" : "expanded";
    setCollapsed(next);
  }, [collapsed]);

  // Leaving the signed-in shell (sign-out re-renders the layout without the
  // sidebar) must not leave the page offset for a sidebar that's gone.
  useEffect(
    () => () => {
      delete document.documentElement.dataset.sidebar;
    },
    [],
  );

  const value = useMemo(() => ({ collapsed, toggle }), [collapsed, toggle]);

  return (
    <SidebarStateContext.Provider value={value}>
      <TooltipProvider delayDuration={0}>
        <aside
          aria-label="Sidebar"
          data-state={collapsed ? "collapsed" : "expanded"}
          className={
            "group/sb fixed left-0 top-0 h-full bg-white dark:bg-[#0e0b16] border-r border-gray-200 dark:border-[#251d3a] flex-col z-50 hidden md:flex transition-all duration-150 " +
            (collapsed ? "w-16" : "w-64")
          }
        >
          <SidebarHeader />
          {children}
        </aside>
      </TooltipProvider>
    </SidebarStateContext.Provider>
  );
}
