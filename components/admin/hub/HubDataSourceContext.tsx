// components/admin/hub/HubDataSourceContext.tsx
"use client";
import React, { createContext, useContext, useMemo } from "react";
import type { HubDataSource, HubEntity, HubViewer } from "./types";

interface Ctx { source: HubDataSource; entity: HubEntity; viewer: HubViewer }
const HubDataContext = createContext<Ctx | null>(null);

/** `viewer` defaults to "admin": /admin and the prototype are admin-only screens. */
export function HubDataSourceProvider({
  source, entity, viewer = "admin", children,
}: Omit<Ctx, "viewer"> & { viewer?: HubViewer; children: React.ReactNode }) {
  const value = useMemo(() => ({ source, entity, viewer }), [source, entity, viewer]);
  return <HubDataContext.Provider value={value}>{children}</HubDataContext.Provider>;
}

export function useHubData(): Ctx {
  const ctx = useContext(HubDataContext);
  if (!ctx) throw new Error("useHubData must be used inside HubDataSourceProvider");
  return ctx;
}
