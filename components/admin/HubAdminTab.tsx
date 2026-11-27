// components/admin/HubAdminTab.tsx
//
// The /admin → Hub tab's wiring: `HubAdminSection` (search, then the hub inline)
// over the LIVE sources, which is the only pairing that makes sense here — the
// mock fixtures are three production rows the prototype route offers for review.
//
// NO TOOL HOST, deliberately. The pencil that owns every tool modal is on the
// page itself, so from /admin the hub's Tools section says what a tool WOULD
// open rather than pretending to open it (`data/live.ts` → `tools()`). Fixing
// that means /admin driving another page's modals, which is a different feature.
//
// The page dynamic-imports THIS rather than HubAdminSection so the sources are
// built inside the lazy chunk too: /admin is a 1,100-line page with sixteen
// other tabs, and none of the hub belongs in its first paint.
"use client";
import React, { useMemo } from "react";
import { toast } from "sonner";
import { HubAdminSection } from "@/components/admin/HubAdminSection";
import { createLiveHubDataSource } from "@/components/admin/hub/data/live";
import { createLiveHubSearchSource } from "@/components/admin/hub/data/liveSearch";

export function HubAdminTab() {
  // Plain objects of closures: a fresh one each render would hand TanStack a new
  // queryFn identity every time (the AdminHubMount rule).
  const dataSource = useMemo(() => createLiveHubDataSource({ announce: (m) => toast(m) }), []);
  const searchSource = useMemo(() => createLiveHubSearchSource(), []);
  return <HubAdminSection dataSource={dataSource} searchSource={searchSource} />;
}

export default HubAdminTab;
