import React, { createContext, useContext, useState, useCallback, useMemo, ReactNode } from "react";

interface SidebarContextType {
  isCollapsed: boolean;
  toggleSidebar: () => void;
}

const SidebarContext = createContext<SidebarContextType | undefined>(undefined);

export function SidebarProvider({ children }: { children: ReactNode }) {
  // Always start collapsed. SSR, first client paint, and post-hydration all
  // agree on this value, so there's no layout shift on reload. The user can
  // still toggle within the session; we deliberately don't persist across
  // reloads so every reload renders identically to the SSR HTML.
  const [isCollapsed, setIsCollapsed] = useState<boolean>(true);

  const toggleSidebar = useCallback(() => {
    setIsCollapsed(prev => !prev);
  }, []);

  const value = useMemo(() => ({ isCollapsed, toggleSidebar }), [isCollapsed, toggleSidebar]);

  return (
    <SidebarContext.Provider value={value}>
      {children}
    </SidebarContext.Provider>
  );
}

export function useSidebar() {
  const context = useContext(SidebarContext);
  // Return default values if used outside of SidebarProvider (e.g., when not logged in)
  if (context === undefined) {
    return {
      isCollapsed: false,
      toggleSidebar: () => {},
    };
  }
  return context;
}

